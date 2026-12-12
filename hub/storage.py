#!/usr/bin/env python3
"""Managed storage maintenance for native Connect Hub installations."""
import argparse
import contextlib
import fcntl
import json
import os
import pathlib
import re
import shutil
import stat
import subprocess
import sqlite3
import tarfile
import tempfile
import time

REV = re.compile(r'[0-9a-f]{40}')
STAMP = re.compile(r'\d{8}T\d{6}Z-\d+')

def atomic(path, value):
    with tempfile.NamedTemporaryFile(mode='w', dir=path.parent, delete=False) as f:
        json.dump(value, f)
        name = f.name
    os.replace(name, path)

def allocated(path, seen=None, device=None):
    seen = set() if seen is None else seen
    try:
        st = path.lstat()
        if device is not None and st.st_dev != device:
            return 0
        key = (st.st_dev, st.st_ino)
        if key in seen:
            return 0
        seen.add(key)
        size = st.st_blocks * 512
        if stat.S_ISDIR(st.st_mode):
            for child in path.iterdir():
                size += allocated(child, seen, device)
        return size
    except OSError:
        return 0

def mount_free(p):
    # Refuse cleanup of any mounted directory, including bind mounts.
    try:
        for line in pathlib.Path('/proc/self/mountinfo').read_text().splitlines():
            mount = line.split()[4].replace('\\040',' ')
            if mount == str(p) or mount.startswith(str(p) + '/'):
                return False
        return True
    except OSError:
        return False

def managed_release(p):
    return (not p.is_symlink() and p.is_dir() and REV.fullmatch(p.name)
            and (p/'BUILD.json').is_file() and (p/'connect-hub').is_file() and mount_free(p))

def references(releases):
    """Protect running executables, cwd, mapped files, open files and service config."""
    protected = set()
    names = {str(p): p for p in releases}
    def check(value):
        for path, p in names.items():
            if path in value:
                protected.add(p)
    for proc in pathlib.Path('/proc').iterdir():
        if not proc.name.isdigit():
            continue
        try:
            for entry in [proc/'exe', proc/'cwd', proc/'root', *(proc/'fd').iterdir()]:
                try:
                    check(os.readlink(entry))
                except FileNotFoundError:
                    pass
            for name in ('maps', 'cmdline'):
                check((proc/name).read_text(errors='replace'))
        except FileNotFoundError:
            continue
        except PermissionError:
            # Cannot prove safety on this host.
            return set(releases)
        except ProcessLookupError:
            continue
    for root in ('/etc/systemd/system', '/usr/lib/systemd/system', '/etc/cron.d'):
        for p in pathlib.Path(root).rglob('*'):
            try:
                if p.is_file() and p.stat().st_size < 1024*1024:
                    check(p.read_text(errors='replace'))
                if p.is_symlink():
                    check(os.readlink(p))
            except OSError:
                continue
    return protected

class Storage:
    def __init__(self, prefix, data, logs):
        self.prefix, self.data, self.logs = map(pathlib.Path, (prefix, data, logs))
        if not (self.data/'.connect-hub-owned').is_file():
            raise ValueError('Not a managed Connect Hub installation')
        self.state = self.prefix/'storage-state.json'
        self.config = self.prefix/'storage-settings.json'
        self.settings = {'enabled': True, 'backups': 3, 'journalMB': 100}
        if self.config.exists():
            self.settings.update(json.loads(self.config.read_text()))

    def plan(self):
        releases = [p for p in (self.prefix/'releases').iterdir() if managed_release(p)]
        current = (self.prefix/'current').resolve()
        previous = (self.prefix/'previous').resolve()
        protected = references(releases) | {current, previous}
        # Never infer the rollback candidate from modification time.
        stale = [p for p in releases if p not in protected] if previous in releases else []
        backups = self.prefix/'backups'
        copies = sorted((p for p in backups.glob('*.tar.gz') if not p.is_symlink()
                         and STAMP.fullmatch(p.name[:-7])), reverse=True)
        good = []
        for p in copies:
            try:
                with tarfile.open(p, 'r:gz') as archive:
                    if archive.getmember('data/.connect-hub-owned').isfile():
                        for member in archive:
                            if member.isfile():
                                with archive.extractfile(member) as f:
                                    while f.read(1024*1024):
                                        pass
                        good.append(p)
            except (OSError, EOFError, tarfile.TarError, KeyError):
                continue
        outdated = good[max(1, self.settings['backups']):]
        return current, previous, releases, stale, outdated

    def report(self):
        current, previous, releases, stale, outdated = self.plan()
        fs = os.statvfs('/')
        total = fs.f_blocks * fs.f_frsize
        used = (fs.f_blocks-fs.f_bfree)*fs.f_frsize
        available = fs.f_bavail*fs.f_frsize
        percent = (100*used+used+available-1)//(used+available) if used+available else 0
        seen = set()
        dev = pathlib.Path('/').stat().st_dev
        def size(paths):
            return sum(allocated(p, seen, dev) for p in paths)
        swap_paths = []
        try:
            for line in pathlib.Path('/proc/swaps').read_text().splitlines()[1:]:
                fields=line.split()
                if len(fields)>1 and fields[1]=='file':
                    swap_paths.append(pathlib.Path(fields[0]))
        except OSError:
            pass
        categories = {
            'network':size([self.data/'integrations', *(p/'bin' for p in releases)]),
            'current':size([current]) if current in releases else 0, 'previous':size([previous]) if previous in releases else 0,
            'obsolete':size([p for p in releases if p not in (current,previous)]),
            'backups':size([self.prefix/'backups']),
            'applicationLogs':size([self.logs]),
            'systemLogs':size([pathlib.Path('/var/log'),pathlib.Path('/run/log/journal')]),
            'swap':size(swap_paths),
            'cache':size([pathlib.Path('/var/cache')]), 'temporary':size([pathlib.Path('/tmp'),pathlib.Path('/var/tmp')]),
        }
        categories['os'] = size([pathlib.Path(x) for x in ('/usr','/boot','/etc','/lib','/lib64','/bin','/sbin','/var/lib')])
        categories['remaining'] = max(0, used-sum(categories.values()))
        return dict(total=total, used=used, available=available, percent=percent,
                    categories=categories, reclaimable=sum(allocated(p) for p in stale+outdated),
                    settings=self.settings, last=json.loads(self.state.read_text()) if self.state.exists() else None)

    def snapshot(self):
        db = self.data/'connect-hub.db'
        envfile = self.data/'panel.env'
        db_config = dict(line.split('=',1) for line in envfile.read_text().splitlines() if '=' in line) if envfile.exists() else {}
        postgres = db_config.get('XUI_DB_TYPE') == 'postgres'
        if not postgres and not db.is_file():
            return
        root = self.prefix/'backups'
        root.mkdir(mode=0o700, exist_ok=True)
        # Avoid creating a second backup on the same day as an update.
        today = time.strftime('%Y%m%d', time.gmtime())
        if any(p.name.startswith(today+'T') for p in root.glob('*.tar.gz')):
            return
        with tempfile.TemporaryDirectory(prefix='storage-snapshot-', dir=root) as tmp:
            stage = pathlib.Path(tmp)/'data'
            shutil.copytree(self.data, stage, symlinks=True,
                            ignore=shutil.ignore_patterns('connect-hub.db','connect-hub.db-wal','connect-hub.db-shm','*.log','update-status.json'))
            if postgres:
                # The DSN is not passed in argv or logged.
                env = dict(os.environ, PGDATABASE=db_config['XUI_DB_DSN'])
                dump = stage/'connect-hub.dump'
                subprocess.run(['pg_dump','--format=custom','--file',str(dump)],env=env,check=True,timeout=300,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
                subprocess.run(['pg_restore','--list',str(dump)],check=True,timeout=60,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            else:
                with contextlib.closing(sqlite3.connect(db.as_uri()+'?mode=ro',uri=True)) as source:
                    with contextlib.closing(sqlite3.connect(stage/'connect-hub.db')) as target:
                        source.backup(target)
                        if target.execute('PRAGMA quick_check').fetchone()[0] != 'ok':
                            raise ValueError('SQLite backup validation failed')
            name = time.strftime('%Y%m%dT%H%M%SZ', time.gmtime())+'-'+str(os.getpid())
            backup = root/name
            pathlib.Path(tmp,'previous-release').write_text(str((self.prefix/'current').resolve()))
            os.rename(tmp,backup)
            self.seal(backup)

    def clean(self):
        before = os.statvfs(self.prefix).f_bavail
        _, _, _, stale, outdated = self.plan()
        removed = []
        for p in stale:
            if p not in references([p]) and managed_release(p) and p not in ((self.prefix/'current').resolve(), (self.prefix/'previous').resolve()):
                shutil.rmtree(p)
                removed.append(p.name)
        for p in (self.prefix/'backups').glob('*'):
            if p.is_symlink() or not p.is_dir() or not STAMP.fullmatch(p.name):
                continue
            if {x.name for x in p.iterdir()} == {'data','previous-release'} and (p/'data'/'.connect-hub-owned').is_file():
                # Legacy managed update archives are identifiable by both the marker and exact layout.
                try:
                    self.seal(p)
                except (OSError, ValueError, tarfile.TarError):
                    continue

        # Retention is recalculated after converting legacy backups.
        _, _, _, _, outdated = self.plan()
        for p in outdated:
            p.unlink()
            removed.append(p.name)
        if os.geteuid() == 0:
            for p in pathlib.Path('/tmp').glob('connect-hub-*'):
                try:
                    if not p.is_symlink() and p.is_dir() and p.stat().st_uid == 0 and time.time()-p.stat().st_mtime > 48*3600 and (p/'.connect-hub-temporary').is_file() and mount_free(p) and not references([p]):
                        shutil.rmtree(p)
                        removed.append(p.name)
                except OSError:
                    continue
        # Journald's own rotation mechanism, only when no administrator-defined
        # storage limits exist. Do not touch other applications' log files.
        configs = [pathlib.Path('/etc/systemd/journald.conf'), *(p for d in ('/etc','/run','/usr/lib','/usr/local/lib') for p in pathlib.Path(d+'/systemd/journald.conf.d').glob('*.conf'))]
        has_limits = any(re.search(r'^\s*(SystemMaxUse|RuntimeMaxUse|MaxRetentionSec)\s*=', p.read_text(errors='replace'), re.M) for p in configs if p.is_file())
        if os.geteuid() == 0 and not has_limits and shutil.which('journalctl'):
            subprocess.run(['journalctl','--rotate','--vacuum-size='+str(self.settings['journalMB'])+'M'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,check=False,timeout=60)
        if os.geteuid() == 0 and shutil.which('apt-get'):
            subprocess.run(['apt-get','clean'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,check=False,timeout=60)
        after = os.statvfs(self.prefix)
        atomic(self.state, {'timestamp':int(time.time()), 'freed':max(0,after.f_bavail-before)*after.f_frsize,'removed':removed})
        return json.loads(self.state.read_text())

    def seal(self, backup):
        # Successful update only: archive the pre-update data, verify it, then remove the redundant directory.
        if not STAMP.fullmatch(backup.name) or backup.parent != self.prefix/'backups':
            raise ValueError('Invalid backup')
        target = backup.with_suffix('.tar.gz')
        if target.exists():
            raise ValueError('Backup archive already exists; original retained')
        temp = target.with_suffix('.tmp')
        with tarfile.open(temp, 'x:gz') as archive:
            archive.add(backup/'data', arcname='data')
            archive.add(backup/'previous-release', arcname='previous-release')
        with tarfile.open(temp, 'r:gz') as archive:
            if not archive.getmember('data/.connect-hub-owned').isfile():
                raise ValueError('Backup invalid')
            for member in archive:
                if member.isfile():
                    with archive.extractfile(member) as f:
                        while f.read(1024*1024):
                            pass
        os.replace(temp,target)
        shutil.rmtree(backup)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--prefix', default='/opt/connect-hub')
    parser.add_argument('--data', default='/etc/connect-hub')
    parser.add_argument('--logs', default='/var/log/connect-hub')
    parser.add_argument('--seal')
    parser.add_argument('--automatic', action='store_true')
    parser.add_argument('--locked', action='store_true')
    args = parser.parse_args()
    s = Storage(args.prefix,args.data,args.logs)
    with contextlib.ExitStack() as stack:
        if not args.locked:
            lock = stack.enter_context(open(s.prefix/'storage.lock','a'))
            fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        if args.seal:
            try:
                s.seal(pathlib.Path(args.seal))
            except (OSError, ValueError, tarfile.TarError):
                pass # Keep the uncompressed backup; release cleanup still proceeds.
        request = {'action':'clean'} if args.automatic else json.load(__import__('sys').stdin)
        action = request.get('action')
        if action == 'settings':
            settings = {k: request[k] for k in ('enabled','backups','journalMB')}
            if type(settings['enabled']) is not bool or type(settings['backups']) is not int or not 1 <= settings['backups'] <= 30 or type(settings['journalMB']) is not int or not 20 <= settings['journalMB'] <= 10000:
                raise ValueError('Invalid settings')
            atomic(s.config,settings)
            s.settings = settings
        if action == 'clean' and (not args.automatic or s.settings['enabled']):
            if args.automatic and not args.seal:
                try:
                    s.snapshot()
                except (OSError, ValueError, sqlite3.Error, subprocess.SubprocessError):
                    pass # Preserve existing snapshots and continue maintenance.
            result = s.clean()
            if not args.automatic:
                result = s.report()
        elif action in ('status','settings','clean'):
            result = s.report()
        else:
            raise ValueError('Invalid action')
        print(json.dumps(result))

if __name__ == '__main__':
    main()
