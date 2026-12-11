"""Native systemd installations. Never modify the source database."""
import contextlib
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import socket
import sqlite3
import ssl
import subprocess
import sys
import time
import uuid

DATA = Path('/etc/connect-hub')
DB = DATA / 'connect-hub.db'
OLD = Path('/etc/x-ui/x-ui.db')
ROOT = DATA / 'migration'
HUB = 'connect-hub.service'
SOURCE = 'x-ui.service'
LEGACY = '/usr/local/x-ui/x-ui'
KEY = 'node_token_key.json'
FILES = (DB.name, KEY, 'initial-access.txt')


class Blocked(Exception):
    pass


def require(value, message):
    if not value:
        raise Blocked(message)


def system(*args):
    return subprocess.run(['systemctl', *args], capture_output=True, text=True, timeout=100, check=True).stdout.strip()


def state(unit, prop):
    return system('show', unit, '-p', prop, '--value')


def write(path, data):
    tmp = path.with_suffix('.tmp')
    tmp.write_bytes(data)
    tmp.replace(path)


@contextlib.contextmanager
def read(path):
    with contextlib.closing(sqlite3.connect(path.as_uri() + '?mode=ro', uri=True)) as db:
        db.execute('pragma trusted_schema=off')
        db.execute('pragma query_only=on')
        yield db


def snapshot(src, dst):
    with read(src) as db, contextlib.closing(sqlite3.connect(dst)) as out:
        db.backup(out)
        out.execute('pragma journal_mode=delete')


# Exact update triggers from MHSanaei/3x-ui v3.12.0 (0ed4e03).
# The Hub migrator recreates them after upgrading the snapshot.
V312_TRIGGERS = {
    'snapshot_revision_inbounds_update': '4225d73485d96d60e5cd66ed5bd980eb74444814d964d39ecb70f165d555d788',
    'snapshot_revision_clients_update': 'a7776bf8e9600c1533fe2a311ba4b7c22e0b6205ce123d7ee586cba57b28fb40',
}


def schema(db, triggers=()):
    result = {}
    for name, kind, sql in db.execute("select name,type,sql from sqlite_master where name not like 'sqlite_%'"):
        if kind == 'trigger' and (sql in triggers or V312_TRIGGERS.get(name) == hashlib.sha256(sql.encode()).hexdigest()):
            continue
        require(kind in ('table', 'index') and 'VIRTUAL TABLE' not in sql.upper(), 'Unsupported SQL objects')
        if kind == 'table':
            require(re.fullmatch('[a-zA-Z0-9_]+', name), 'Invalid table')
            result[name] = {r[1] for r in db.execute('select * from pragma_table_xinfo(?)', (name,))}
    return result


def inspect(src):
    with read(src) as db, read(DB) as target:
        triggers = {row[0] for row in target.execute("select sql from sqlite_master where type='trigger'")}
        tables, supported = schema(db,triggers), schema(target,triggers)
        require({'users','settings','inbounds','client_traffics'} <= tables.keys(), 'Expected 3X-UI SQLite database')
        extra = [t for t in tables if not tables[t] <= supported.get(t, set())]
        require(not extra, 'Incompatible schema: ' + ', '.join(extra))
        require(db.execute('pragma integrity_check').fetchone() == ('ok',), 'SQLite integrity check failed')
        require(not db.execute('pragma foreign_key_check').fetchone(), 'Broken references')
        require(db.execute('select 1 from users limit 1').fetchone(), 'Missing panel account')
        opts = dict(db.execute('select key,value from settings'))
        for prefix in ('web','sub'):
            cert, key = [opts.get(prefix + k,'') for k in ('CertFile','KeyFile')]
            if cert or key:
                require(cert and key and Path(cert).is_absolute() and Path(key).is_absolute(), 'Missing TLS files')
                ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER).load_cert_chain(cert,key,password='')
        if opts.get('xrayTemplateConfig'):
            template = json.loads(opts['xrayTemplateConfig'])
            require(isinstance(template,dict) and 'outbounds' in template,'Invalid Xray template')
        ports = [int(opts.get('webPort',2053))]
        if opts.get('subEnable','true') == 'true':
            ports.append(int(opts.get('subPort',2096)))
        for port, protocol, settings, stream in db.execute('select port,protocol,settings,stream_settings from inbounds where enable=1'):
            require(protocol in ('vless','vmess','trojan','shadowsocks','http','socks','mixed'), 'Unsupported inbound protocol')
            json.loads(settings)
            config = json.loads(stream or '{}')
            for item in config.get('tlsSettings',{}).get('certificates',[]):
                for name in ('certificateFile','keyFile'):
                    if item.get(name):
                        require(Path(item[name]).is_absolute() and Path(item[name]).is_file(), 'Missing Xray TLS file')
            ports.append(int(port))
        require(len(set(ports)) == len(ports) and all(0<p<65536 for p in ports), 'Listener conflict')
        path = opts.get('webBasePath','/')
        require(re.fullmatch('/[a-zA-Z0-9_./-]*',path), 'Unsupported panel path')
        return dict(ports=ports,path=path,tls=bool(opts.get('webCertFile')),inbounds=db.execute('select count(*) from inbounds').fetchone()[0])


def health(info):
    for _ in range(30):
        try:
            for port in info['ports']:
                with socket.create_connection(('127.0.0.1',port),timeout=1):
                    pass
            url = ('https' if info['tls'] else 'http') + '://127.0.0.1:' + str(info['ports'][0]) + info['path']
            subprocess.run(['curl','--noproxy','*','-kfs','--max-time','3','-o','/dev/null',url],check=True)
            system('is-active',HUB)
            return
        except (OSError,subprocess.CalledProcessError):
            time.sleep(1)
    raise Blocked('Panel or listener unavailable')


def save(folder):
    folder.mkdir()
    snapshot(DB,folder / DB.name)
    for name in FILES[1:]:
        if (DATA/name).exists():
            shutil.copyfile(DATA/name,folder/name)


def replace(folder):
    for suffix in ('-wal','-shm','-journal'):
        Path(str(DB)+suffix).unlink(missing_ok=True)
    for name in FILES:
        if (folder/name).exists():
            tmp = DATA/(name+'.incoming')
            shutil.copyfile(folder/name,tmp)
            tmp.replace(DATA/name)
        else:
            (DATA/name).unlink(missing_ok=True)


def restore(folder, meta):
    system('stop',HUB)
    replace(folder)
    if meta['enabled']:
        system('enable',SOURCE)
    if meta['active']:
        system('start',SOURCE)
    system('start',HUB)


def record(job, meta, status):
    meta['status'] = status
    write(job/'status.json',json.dumps(meta).encode())


def migrate(job, local):
    meta = dict(id=job.name,time=int(time.time()),local=local,active=False,enabled=False)
    record(job,meta,'checking')
    before = job/'before'
    incoming = job/'source'
    incoming.mkdir()
    stopped = False
    saved = False
    try:
        require(DB.is_file() and state(HUB,'ActiveState')=='active','Native SQLite installation required')
        if local:
            version = subprocess.check_output([LEGACY,'-v'],timeout=10,text=True).strip()
            require(re.fullmatch(r'v?3\.1[12]\.\d+',version),'Unsupported 3X-UI version')
            meta['version'] = version
            require(OLD.is_file() and not OLD.is_symlink(),'Missing x-ui.db')
            for drop in state(SOURCE,'DropInPaths').split():
                require(Path(drop).name=='10-xui-sandbox.conf' and all(
                    line.strip().startswith(('#','[Service]','ReadWritePaths=','ReadWriteDirectories=','SystemCallFilter=','SystemCallErrorNumber='))
                    for line in Path(drop).read_text().splitlines() if line.strip()),'Custom service overrides')
            for f in ('/etc/default/x-ui','/etc/conf.d/x-ui','/etc/sysconfig/x-ui'):
                if Path(f).exists():
                    require(not re.search(r'(?m)^\s*(?:export\s+)?(?:XUI_|NODE_TOKEN)',Path(f).read_text()),'Custom 3X-UI environment')
            meta['active'] = state(SOURCE,'ActiveState')=='active'
            mode = state(SOURCE,'UnitFileState')
            require(mode in ('enabled','disabled'),'Unsupported x-ui service')
            meta['enabled'] = mode=='enabled'
            inspect(OLD)
        else:
            require(not OLD.exists() and state(SOURCE,'ActiveState')=='inactive','Use local migration on this host')
            inspect(job/'upload.db')
        record(job,meta,'switching')
        stopped = True
        if local:
            system('stop',SOURCE)
            if meta['enabled']:
                system('disable',SOURCE)
        system('stop',HUB)
        save(before)
        saved = True
        snapshot(OLD if local else job/'upload.db',incoming/DB.name)
        if local and (OLD.parent/KEY).is_file():
            shutil.copyfile(OLD.parent/KEY,incoming/KEY)
        info = inspect(incoming/DB.name)
        for port in info['ports']:
            with socket.socket() as sock:
                sock.setsockopt(socket.SOL_SOCKET,socket.SO_REUSEADDR,1)
                sock.bind(('',port))
        access = dict(line.split('=',1) for line in (DATA/'initial-access.txt').read_text().splitlines() if '=' in line)
        from urllib.parse import urlsplit
        host = urlsplit(access['URL']).hostname
        if ':' in host:
            host = '['+host+']'
        scheme = 'https' if info['tls'] else 'http'
        tail = ':'+str(info['ports'][0])+info['path']
        write(incoming/'initial-access.txt',f'URL={scheme}://{host}{tail}\nLOCAL_URL={scheme}://127.0.0.1{tail}\n'.encode())
        replace(incoming)
        system('start',HUB)
        health(info)
        record(job,meta,'verified')
    except Exception as exc:
        meta['error'] = str(exc) if isinstance(exc,Blocked) else type(exc).__name__
        record(job,meta,'recovering' if stopped else 'blocked')
        if stopped:
            if saved:
                restore(before,meta)
            else:
                if meta['enabled']:
                    system('enable',SOURCE)
                if meta['active']:
                    system('start',SOURCE)
                system('start',HUB)
            record(job,meta,'rolled-back')
        raise


def history():
    return [json.loads(p.read_bytes()) for p in sorted(ROOT.glob('*/status.json'),key=lambda p:p.stat().st_mtime_ns,reverse=True)]


def run(action, job=None):
    os.umask(0o077)
    ROOT.mkdir(mode=0o700,exist_ok=True)
    with (ROOT/'lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        entries = history()
        last = next((e for e in entries if e['status'] not in ('blocked','rolled-back')),None)
        if action=='status':
            return dict(local=OLD.is_file(),history=entries[:50])
        if action=='remove':
            require(last and last['local'] and last['status']=='verified','Local migration required')
            require(state(SOURCE,'ActiveState')=='inactive' and state(SOURCE,'UnitFileState')=='disabled','Source must remain stopped')
            health(inspect(DB))
            folder = ROOT/last['id']
            unit = Path(state(SOURCE,'FragmentPath'))
            binary = Path('/usr/local/x-ui/x-ui')
            require(str(unit) in ('/etc/systemd/system/x-ui.service','/usr/lib/systemd/system/x-ui.service','/lib/systemd/system/x-ui.service'),'Custom service')
            require('/usr/local/x-ui/x-ui' in unit.read_text(),'Custom service executable')
            files = [unit,binary]
            cli = Path('/usr/bin/x-ui')
            if cli.exists() and not cli.is_symlink() and '/usr/local/x-ui' in cli.read_text():
                files.append(cli)
            archive = folder/('removed-'+uuid.uuid4().hex)
            archive.mkdir()
            for n,path in enumerate(files):
                require(path.is_file() and not path.is_symlink(),'Unexpected source file')
                shutil.copy2(path,archive/str(n))
            write(archive/'paths.json',json.dumps(list(map(str,files))).encode())
            try:
                for path in files:
                    path.unlink()
                system('daemon-reload')
                record(folder,last,'removed')
            except Exception:
                for n,path in enumerate(files):
                    if not path.exists():
                        shutil.copy2(archive/str(n),path)
                system('daemon-reload')
                raise
            return {}
        if action=='rollback':
            require(last and last['status']=='verified','No verified migration')
            folder = ROOT/last['id']
            system('stop',HUB)
            try:
                save(folder/('fallback-'+uuid.uuid4().hex))
            except Exception:
                system('start',HUB)
                raise
            restore(folder/'before',last)
            record(folder,last,'rolled-back')
            return {}
        require(not last,'Previous migration still pending or active')
        require(action in ('local','import','check','preview'),'Unknown operation')
        if action=='check':
            return inspect(OLD)
        if job is None:
            job = ROOT/uuid.uuid4().hex
            job.mkdir()
        if action=='preview':
            upload = job/'upload.db'
            try:
                write(upload,sys.stdin.buffer.read(67108865))
                require(upload.stat().st_size<=67108864,'64 MiB limit')
                info = inspect(upload)
                return dict(info,token=job.name)
            except Exception:
                shutil.rmtree(job)
                raise
        migrate(job,action=='local')
        return {}


if __name__=='__main__':
    try:
        token = sys.argv[2] if len(sys.argv)>2 else ''
        require(not token or re.fullmatch('[0-9a-f]{32}',token),'Invalid token')
        print(json.dumps(run(sys.argv[1],ROOT/token if token else None)))
    except Exception as error:
        print(json.dumps(dict(error=str(error) if isinstance(error,Blocked) else type(error).__name__)))
        sys.exit(1)
