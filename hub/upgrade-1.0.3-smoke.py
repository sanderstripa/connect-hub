#!/usr/bin/env python3
"""Verify historical and current-release upgrades on fresh hosted runners."""
import hashlib
import http.cookiejar
import json
import os
import pathlib
import socket
import ssl
import subprocess
import tarfile
import tempfile
import time
import urllib.parse
import urllib.request
import zipfile
from download import download

ROOT = pathlib.Path(__file__).resolve().parent.parent
PREVIOUS_SHA256 = 'efa15d570884e5e52056f965a607eb0034a8619c906f1ce4cfaac7d8756c1259'
PREVIOUS_URL = ('https://github.com/sanderstripa/connect-hub/releases/download/'
                'v1.0.9/connect-hub-linux-amd64.tar.gz')
CHECK_XRAY = os.environ.get('CONNECT_HUB_UPGRADE_XRAY') == '1'
PREVIOUS_VERSION = '1.0.9'
if CHECK_XRAY:
    PREVIOUS_VERSION = '1.1.1'
    PREVIOUS_SHA256 = '09af69511b83523e9430cd80c038e8dce9ac85b62f97535baca0657eec7ee5a3'
    PREVIOUS_URL = PREVIOUS_URL.replace('v1.0.9/', 'v1.1.1/')
if os.environ.get('CONNECT_HUB_UPGRADE_125') == '1':
    PREVIOUS_VERSION = '1.2.5'
    PREVIOUS_SHA256 = '85fc3a4292d8d6d101e9257381d6d2285d01aabf7be96b4794d15bbda9563794'
    PREVIOUS_URL = 'https://github.com/sanderstripa/connect-hub/releases/download/v1.2.5/connect-hub-linux-amd64.tar.gz'
XRAY_BIN = '/opt/connect-hub/current/bin/xray-linux-amd64'
XRAY_FIXTURE_URL = 'https://github.com/XTLS/Xray-core/releases/download/v26.10.31/Xray-linux-64.zip'
XRAY_FIXTURE_SHA256 = 'e4bd9119f50ae7c41658b1abd0679ae06f98bd864a2907ff33f2f2cf7081b214'
ACCESS = '/etc/connect-hub/initial-access.txt'
BIN = '/opt/connect-hub/current/connect-hub'


def sudo(*args):
    return subprocess.check_output(['sudo', *map(str, args)], text=True)


def install(script, archive, digest, *flags):
    sudo('env', 'CONNECT_HUB_TLS_MODE=selfsigned', 'CONNECT_HUB_LISTEN=127.0.0.1',
         'CONNECT_HUB_HOST=127.0.0.1', 'bash', script, '--package', archive,
         '--sha256', digest, *flags)


def login(credentials):
    tls = ssl.create_default_context(cadata=sudo('cat', '/opt/connect-hub/tls/fullchain.pem'))
    client = urllib.request.build_opener(
        urllib.request.ProxyHandler({}), urllib.request.HTTPSHandler(context=tls),
        urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()),
    )
    csrf = None

    def request(path, payload=None, form=False):
        headers = {'X-CSRF-Token': csrf} if csrf else {}
        body = None
        if payload is not None:
            headers['Content-Type'] = 'application/x-www-form-urlencoded' if form else 'application/json'
            body = (urllib.parse.urlencode(payload) if form else json.dumps(payload)).encode()
        req = urllib.request.Request(credentials['LOCAL_URL'] + path, data=body, headers=headers)
        with client.open(req, timeout=15) as response:
            result = json.load(response)
        assert result['success'], f'{path}: {result.get("msg")}'
        return result.get('obj')

    for attempt in range(25):
        try:
            csrf = request('csrf-token')
            break
        except OSError:
            if attempt == 24:
                raise
            time.sleep(1)
    request('login', {'username': credentials['USERNAME'], 'password': credentials['PASSWORD']}, form=True)
    csrf = request('csrf-token')
    return request


def select_xray_fixture(temp):
    # Test the panel installer independently of the OLD panel's unauthenticated
    # GitHub release-list API. The actual updater has its own checksum, swap and
    # rollback regressions in server_xray_update_test.go.
    data = download(XRAY_FIXTURE_URL, user_agent='Connect-Hub-upgrade-test', limit=64 << 20)
    assert hashlib.sha256(data).hexdigest() == XRAY_FIXTURE_SHA256, 'Official Xray fixture checksum mismatch'
    archive_path = temp / 'selected-xray.zip'
    archive_path.write_bytes(data)
    with zipfile.ZipFile(archive_path) as archive:
        for name in ('xray', 'geoip.dat', 'geosite.dat'):
            path = temp / name
            path.write_bytes(archive.read(name))
            assert path.stat().st_size
    sudo('systemctl', 'stop', 'connect-hub')
    try:
        sudo('install', '-m', '0755', temp / 'xray', XRAY_BIN)
        for name in ('geoip.dat', 'geosite.dat'):
            sudo('install', '-m', '0644', temp / name, '/opt/connect-hub/current/bin/' + name)
        assert 'Xray 26.10.31 ' in sudo(XRAY_BIN, '-version')
    finally:
        sudo('systemctl', 'start', 'connect-hub')


def main():
    assert os.environ.get('GITHUB_ACTIONS') == 'true'
    assert os.environ.get('RUNNER_ENVIRONMENT') == 'github-hosted'
    assert not pathlib.Path('/opt/connect-hub').exists(), 'A fresh runner is required'
    with tempfile.TemporaryDirectory(prefix='connect-hub-103-upgrade-') as directory:
        temp = pathlib.Path(directory)
        previous = temp / 'previous.tar.gz'
        previous.write_bytes(download(PREVIOUS_URL, user_agent='Connect-Hub-upgrade-test'))
        assert hashlib.sha256(previous.read_bytes()).hexdigest() == PREVIOUS_SHA256
        previous_install = temp / 'install.sh'
        with tarfile.open(previous) as archive:
            previous_install.write_bytes(archive.extractfile('connect-hub/hub/install.sh').read())

        try:
            install(previous_install, previous, PREVIOUS_SHA256)
            assert sudo(BIN, '-v').strip() == PREVIOUS_VERSION
            before = sudo('cat', ACCESS)
            credentials = dict(line.split('=', 1) for line in before.splitlines())
            api = login(credentials)
            with socket.socket() as listener:
                listener.bind(('127.0.0.1', 0))
                port = listener.getsockname()[1]
            preset = subprocess.check_output(['node', '-e', '''
const {preset, selection} = require('./apps/windows-installer/connections.cjs');
const port = Number(process.argv[1]);
const inbound = preset('sudoku', selection({
  name: 'Upgrade fixture', email: 'upgrade-key', host: '127.0.0.1', port, protocols: ['sudoku'],
}), port);
inbound.listen = '127.0.0.1';
process.stdout.write(JSON.stringify(inbound));
''', str(port)], text=True, cwd=ROOT)
            api('panel/api/inbounds/add', json.loads(preset))

            def inbound(request):
                return next(row for row in request('panel/api/inbounds/list') if row['port'] == port)

            def client(row):
                settings = row['settings']
                return (json.loads(settings) if isinstance(settings, str) else settings)['clients'][0]

            saved = inbound(api)
            saved_key = client(saved)['sudokuKey']
            assert saved_key

            if CHECK_XRAY:
                # Install a real checksum-pinned official release, independent of the GitHub API.
                select_xray_fixture(temp)
                assert client(inbound(login(credentials)))['sudokuKey'] == saved_key
                assert 'Xray 26.10.31 ' in sudo(XRAY_BIN, '-version')
                selected = sudo('sha256sum', XRAY_BIN).split()[0]
                geodata = {name: sudo('sha256sum', '/opt/connect-hub/current/bin/' + name).split()[0]
                           for name in ('geoip.dat', 'geosite.dat')}

            # A legacy deployment with 27 accumulated builds must be cleaned by
            # the first successful update, retaining the exact old active release.
            previous_active = sudo('readlink', '-f', '/opt/connect-hub/current').strip()
            sudo('python3', '-c', """
import pathlib
root=pathlib.Path('/opt/connect-hub/releases')
for i in range(26):
    p=root/f'{i:040x}'
    p.mkdir()
    (p/'BUILD.json').write_text('{}')
    (p/'connect-hub').write_bytes(b'legacy fixture')
""")
            candidate = ROOT / 'dist/connect-hub-linux-amd64.tar.gz'
            if CHECK_XRAY:
                with tarfile.open(candidate) as package:
                    bundled = hashlib.sha256(package.extractfile('connect-hub/bin/xray-linux-amd64').read()).hexdigest()
                assert bundled != selected, 'Regression fixture must select a different core than the new package'
            install(ROOT / 'hub/install.sh', candidate,
                    hashlib.sha256(candidate.read_bytes()).hexdigest(), '--update')
            current_active = sudo('readlink', '-f', '/opt/connect-hub/current').strip()
            assert sudo('readlink', '-f', '/opt/connect-hub/previous').strip() == previous_active
            retained = set(sudo('find', '/opt/connect-hub/releases', '-mindepth', '1', '-maxdepth', '1', '-type', 'd').splitlines())
            assert retained == {current_active, previous_active}, retained
            report = json.loads(sudo('cat', '/opt/connect-hub/storage-state.json'))
            assert len(report['removed']) >= 26, report
            print('PASS: first update removed 26 stale builds, preserved prior active release, recorded maintenance', flush=True)
            expected = (ROOT / 'internal/config/version').read_text().strip()
            assert sudo(BIN, '-v').strip() == expected
            pid = sudo('systemctl', 'show', 'connect-hub', '-p', 'MainPID', '--value').strip()
            status = dict(line.split(':', 1) for line in sudo('cat', f'/proc/{pid}/status').splitlines() if ':' in line)
            assert int(status['CapEff'].strip(), 16) & 0xc0 == 0xc0, 'identity-switch capabilities missing from running panel'
            assert status['NoNewPrivs'].strip() == '1', 'NoNewPrivileges must remain enabled'
            assert sudo('cat', ACCESS) == before
            after = inbound(login(credentials))
            assert (after['id'], after['remark'], after['protocol'], after['enable']) == (
                saved['id'], saved['remark'], saved['protocol'], saved['enable'],
            )
            assert client(after)['sudokuKey'] == saved_key
            sudo('python3','-c',"import pathlib,tarfile; p=pathlib.Path('/opt/connect-hub/backups'); assert any('data/connect-hub.db' in tarfile.open(a).getnames() for a in p.glob('*.tar.gz'))")
            if CHECK_XRAY:
                assert 'Xray 26.10.31 ' in sudo(XRAY_BIN, '-version')
                assert sudo('sha256sum', XRAY_BIN).split()[0] == selected
                for name, digest in geodata.items():
                    assert sudo('sha256sum', '/opt/connect-hub/current/bin/' + name).split()[0] == digest
                print('PASS: independently selected Xray and Geodata survive panel update')
            print(f'PASS: installed {PREVIOUS_VERSION} → {expected} retains login, access settings, inbound and key')
        finally:
            subprocess.run(['sudo', 'systemctl', 'stop', 'connect-hub'], check=False)


if __name__ == '__main__':
    main()
