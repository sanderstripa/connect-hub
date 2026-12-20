#!/usr/bin/env python3
"""Native core release catalog and transactional installer for Connect Hub."""
import hashlib
import json
import os
import pathlib
import pwd
import re
import shutil
import struct
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.request
import fcntl

PREFIX = pathlib.Path('/opt/connect-hub')
DATA = pathlib.Path('/etc/connect-hub')
REPOS = {'sudoku': 'sanderstripa/sudoku-ui', 'sudoku-original': 'SUDOKU-ASCII/sudoku', 'mtg': 'MHSanaei/mtg-multi'}
ARCH = {'x86_64': 'amd64', 'aarch64': 'arm64'}.get(os.uname().machine)
TAG = re.compile(r'(?:core-)?v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?')
DIGEST = re.compile(r'sha256:([0-9a-f]{64})')
MAX_ARCHIVE = 128 * 1024 * 1024


def request(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Connect-Hub', 'Accept': 'application/vnd.github+json'}), timeout=30)


def catalog(kind):
    repo = REPOS[kind]
    with request(f'https://api.github.com/repos/{repo}/releases?per_page=40') as response:
        data = json.load(response)
    result = []
    for release in data:
        tag = release.get('tag_name', '')
        if release.get('draft') or not TAG.fullmatch(tag) or (kind == 'sudoku') != tag.startswith('core-'):
            continue
        name = (f'sudoku-core-linux-{ARCH}.tar.gz' if kind == 'sudoku' else f'sudoku-linux-{ARCH}.tar.gz' if kind == 'sudoku-original' else f'mtg-multi-{tag[1:]}-linux-{ARCH}.tar.gz')
        expected = f'https://github.com/{repo}/releases/download/{tag}/{name}'
        for asset in release.get('assets', []):
            match = DIGEST.fullmatch(asset.get('digest') or '')
            if asset.get('name') == name and asset.get('browser_download_url') == expected and match:
                result.append({'version': tag, 'prerelease': release.get('prerelease', False), 'url': expected, 'sha256': match[1]})
    return result


def validate_elf(path, arch):
    with path.open('rb') as f:
        header = f.read(64)
    if len(header) != 64 or header[:6] != b'\x7fELF\x02\x01' or struct.unpack_from('<H', header, 18)[0] != {'amd64': 62, 'arm64': 183}[arch]:
        raise RuntimeError('Unexpected executable architecture or format')


def extract(archive, candidate, kind):
    expected = 'sudoku' if kind.startswith('sudoku') else 'mtg-multi'
    with tarfile.open(archive, 'r:gz') as tar:
        members = [m for m in tar.getmembers() if m.isfile() and pathlib.PurePosixPath(m.name).name == expected]
        if len(members) != 1 or members[0].size > MAX_ARCHIVE:
            raise RuntimeError('Invalid core archive')
        with tar.extractfile(members[0]) as source, candidate.open('wb') as dest:
            shutil.copyfileobj(source, dest)
    candidate.chmod(0o755)
    validate_elf(candidate, ARCH)


def run(args, timeout=30):
    return subprocess.check_output(args, stderr=subprocess.STDOUT, timeout=timeout, text=True)


def publish(state):
    path = PREFIX / 'core-update-state.json'
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps(state))
    tmp.chmod(0o600)
    tmp.replace(path)
    if state.get('state') in ('success', 'failed'):
        history = PREFIX / 'core-update-history.jsonl'
        if history.exists() and history.stat().st_size > 1024 * 1024:
            history.replace(history.with_suffix('.previous.jsonl'))
        with os.fdopen(os.open(history, os.O_WRONLY | os.O_APPEND | os.O_CREAT, 0o600), 'a') as journal:
            journal.write(json.dumps(state) + '\n')



def health():
    access = DATA / 'initial-access.txt'
    url = next((line[10:] for line in access.read_text().splitlines() if line.startswith('LOCAL_URL=')), '')
    if not re.fullmatch(r'https?://127\.0\.0\.1:\d+(/[^\s]*)?', url):
        raise RuntimeError('Invalid local health URL')
    for _ in range(30):
        if subprocess.run(['/usr/bin/systemctl', 'is-active', '--quiet', 'connect-hub'], check=False).returncode == 0 and subprocess.run(['/usr/bin/curl', '--noproxy', '*', '--insecure', '--silent', '--show-error', '--max-time', '2', '--output', '/dev/null', url], check=False).returncode == 0:
            return
        time.sleep(1)
    raise RuntimeError('Connect Hub did not recover after restart')


def listeners(kind):
    """Snapshot active client TCP listeners owned by the selected core."""
    # MTG allocates a fresh private management port for every manager
    # restart. It is not a client listener and must not be compared to its
    # old address. Read only the generated top-level API bind setting;
    # never exclude all loopback listeners (clients may use them too).
    ephemeral = set()
    if kind == 'mtg':
        configs = PREFIX / 'current' / 'bin' / 'mtproto'
        for config in configs.glob('mtg-*.toml'):
            if config.is_symlink() or not config.is_file():
                raise RuntimeError('Invalid managed MTG configuration')
            top = config.read_text().split('\n[', 1)[0]
            match = re.search(r'^api-bind-to = "(127\.0\.0\.1:\d+)"$', top, re.MULTILINE)
            if match:
                ephemeral.add(match[1])
    if kind == 'sudoku':
        # Native Sudoku also allocates a private Controller endpoint on each
        # start. Only exclude the exact generated loopback API bind, never
        # a client listener or the rest of the loopback interface.
        configs = DATA / 'integrations' / 'native-sudoku'
        for config in configs.glob('*/server.json'):
            if config.is_symlink() or config.parent.is_symlink() or not config.is_file():
                raise RuntimeError('Invalid managed Sudoku configuration')
            address = json.loads(config.read_text()).get('external_controller', '')
            if isinstance(address, str) and re.fullmatch(r'127\.0\.0\.1:[0-9]+', address):
                ephemeral.add(address)
    result = set()
    for line in run(['/usr/bin/ss', '-H', '-ltnp']).splitlines():
        fields = line.split()
        if len(fields) >= 6 and ('"' + kind + '-linux-' in line or '"' + kind + '"' in line):
            if fields[3] not in ephemeral:
                result.add(fields[3])
    return result


def verify_listeners(kind, expected):
    for _ in range(30):
        if expected <= listeners(kind):
            return
        time.sleep(1)
    raise RuntimeError('Core did not recover all previously active client listeners: ' + ', '.join(sorted(expected - listeners(kind))))


def install(kind, tag):
    if os.geteuid() != 0 or not (DATA / '.connect-hub-owned').is_file() or not ARCH:
        raise RuntimeError('Managed native installation required')
    active = (PREFIX / 'current').resolve(strict=True)
    if active.parent != PREFIX / 'releases':
        raise RuntimeError('Invalid managed release path')
    binary_kind = 'sudoku' if kind.startswith('sudoku') else kind
    binary = active / 'bin' / f'{binary_kind}-linux-{ARCH}'
    if not binary.is_file() or binary.is_symlink():
        raise RuntimeError('Core is absent or unmanaged')
    state = {'state': 'running', 'component': kind, 'version': tag, 'startedAt': int(time.time())}
    with (PREFIX / 'storage.lock').open('a') as lock:
        publish(state)
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            if binary_kind == 'sudoku':
                # Never replace the other variant, even through a direct API request.
                marker = binary.with_name('sudoku.independent.json')
                if marker.is_file():
                    identity = json.loads(marker.read_text())
                    installed = identity.get('version', '')
                    if identity.get('sha256') != hashlib.sha256(binary.read_bytes()).hexdigest():
                        raise RuntimeError('Sudoku identity checksum mismatch')
                else:
                    source = json.loads((active / 'BUILD.json').read_text())['dependencies']['sudoku'][ARCH]['url']
                    installed = source.split('/download/')[1].split('/')[0]
                    if not source.startswith('https://github.com/' + REPOS[kind] + '/'):
                        raise RuntimeError('Unknown Sudoku release provenance')
                if not TAG.fullmatch(installed) or (kind == 'sudoku') != installed.startswith('core-'):
                    raise RuntimeError('Installed Sudoku variant does not match requested variant')
            release = next((r for r in catalog(kind) if r['version'] == tag), None)
            if not release:
                raise RuntimeError('Release has no verified compatible artifact')
            with tempfile.TemporaryDirectory(prefix='core-update-', dir=PREFIX) as work:
                directory = pathlib.Path(work)
                directory.chmod(0o755)
                archive, candidate = directory / 'archive', directory / 'candidate'
                with request(release['url']) as source, archive.open('wb') as dest:
                    remaining = MAX_ARCHIVE
                    while chunk := source.read(min(65536, remaining + 1)):
                        remaining -= len(chunk)
                        if remaining < 0:
                            raise RuntimeError('Core archive too large')
                        dest.write(chunk)
                if hashlib.sha256(archive.read_bytes()).hexdigest() != release['sha256']:
                    raise RuntimeError('Core archive checksum mismatch')
                extract(archive, candidate, kind)
                if kind == 'mtg':
                    version = run(['/usr/sbin/runuser', '-u', 'connect-hub', '--', str(candidate), '--version'])
                    if version.split()[0] != tag[1:]:
                        raise RuntimeError('MTG release version mismatch')
                    # The managed configuration is deliberately root-owned. Give
                    # the unprivileged verifier an isolated private copy, never
                    # weaken ownership or permissions on an active config.
                    for config_file in (binary.parent / 'mtproto').glob('mtg-*.toml'):
                        if config_file.is_symlink() or not config_file.is_file():
                            raise RuntimeError('Invalid managed MTG configuration')
                        account = pwd.getpwnam('connect-hub')
                        probe_config = directory / config_file.name
                        shutil.copyfile(config_file, probe_config)
                        probe_config.chmod(0o600)
                        os.chown(probe_config, account.pw_uid, account.pw_gid)
                        run(['/usr/sbin/runuser', '-u', 'connect-hub', '--', str(candidate), 'access', str(probe_config)])
                elif kind.startswith('sudoku'):
                    # The upstream compatibility client is not sufficient. A
                    # candidate must pass the actual Connect Hub native-listen and
                    # access-control probe in a private network namespace.
                    run(['/usr/bin/unshare', '--net', '/usr/bin/python3', '-I', str(active / 'hub' / 'sudoku_update_probe.py'), str(candidate)], 60)
                digest = hashlib.sha256(candidate.read_bytes()).hexdigest()
                if digest == hashlib.sha256(binary.read_bytes()).hexdigest():
                    raise RuntimeError('This core is already installed')
                marker = binary.with_name(binary_kind + '.independent.json')
                checksum = binary.with_name('sudoku.sha256')
                backups = {file: file.read_bytes() if file.is_file() else None for file in [marker] + ([checksum] if binary_kind == 'sudoku' else [])}
                # Retain a recovery copy outside the temporary download directory,
                # including when a subsequent rollback or service restart fails.
                recovery = PREFIX / 'backups' / ('core-' + kind + '-' + str(time.time_ns()))
                recovery.mkdir(parents=True, mode=0o700)
                (recovery / ".connect-hub-core-backup").touch()
                backup = directory / 'previous'
                expected_listeners = listeners(binary_kind)
                shutil.copy2(binary, backup)
                shutil.copy2(binary, recovery / binary.name)
                for source, content in backups.items():
                    if content is not None:
                        (recovery / source.name).write_bytes(content)
                owner = binary.stat()
                try:
                    run(['/usr/bin/systemctl', 'stop', 'connect-hub'])
                    os.chown(candidate, owner.st_uid, owner.st_gid)
                    candidate.replace(binary)
                    if binary_kind == 'sudoku':
                        checksum.write_text(digest)
                    marker.write_text(json.dumps({'version': tag, 'sha256': digest}))
                    run(['/usr/bin/systemctl', 'start', 'connect-hub'])
                    health()
                    verify_listeners(binary_kind, expected_listeners)
                except Exception:
                    subprocess.run(['/usr/bin/systemctl', 'stop', 'connect-hub'], check=False)
                    backup.replace(binary)
                    os.chown(binary, owner.st_uid, owner.st_gid)
                    for file, content in backups.items():
                        if content is None:
                            file.unlink(missing_ok=True)
                        else:
                            file.write_bytes(content)
                    run(['/usr/bin/systemctl', 'start', 'connect-hub'])
                    health()
                    verify_listeners(binary_kind, expected_listeners)
                    raise
            owned = sorted((p for p in (PREFIX / 'backups').glob('core-' + kind + '-*')
                            if p.is_dir() and not p.is_symlink() and (p / '.connect-hub-core-backup').is_file()),
                           key=lambda p: p.name, reverse=True)
            for stale in owned[3:]:
                try:
                    shutil.rmtree(stale)
                except OSError:
                    pass
            state.update(state='success', finishedAt=int(time.time()))
        except Exception as exc:
            state.update(state='failed', error=str(exc)[-2000:], finishedAt=int(time.time()))
        publish(state)
    return 0 if state['state'] == 'success' else 1


if __name__ == '__main__':
    if len(sys.argv) == 3 and sys.argv[1] == 'catalog' and sys.argv[2] in REPOS:
        print(json.dumps(catalog(sys.argv[2])))
    elif len(sys.argv) == 4 and sys.argv[1] == 'install' and sys.argv[2] in REPOS and TAG.fullmatch(sys.argv[3]):
        sys.exit(install(sys.argv[2], sys.argv[3]))
    else:
        sys.exit('Invalid core update operation')
