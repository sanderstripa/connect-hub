"""Validate the packaged helper on a disposable GitHub-hosted Linux runner."""
import json
import os
from pathlib import Path
import secrets
import subprocess
import tempfile
import time

if os.environ.get('RUNNER_ENVIRONMENT') != 'github-hosted' or os.environ.get('GITHUB_ACTIONS') != 'true':
    raise SystemExit('Requires a disposable GitHub runner')

root = Path(__file__).resolve().parents[1]
unit = '/etc/systemd/system/x-ui.service'
prefix = '/usr/local/x-ui'
helper = '/opt/connect-hub/current/hub/migration.py'
source = '0ed4e0355cf1fe94a396d60cb637745a2ded28ec'


def sudo(*args):
    return subprocess.check_output(['sudo',*args],text=True).strip()


for item in (unit,prefix,'/etc/x-ui','/usr/bin/x-ui'):
    sudo('test','!','-e',item)
assert sudo('systemctl','show','x-ui','-p','LoadState','--value')=='not-found'
with tempfile.TemporaryDirectory() as tmp:
    path = Path(tmp)
    def run(*cmd):
        subprocess.run(cmd,cwd=path,check=True)
    run('git','init','-q')
    run('git','fetch','--depth=1','https://github.com/MHSanaei/3x-ui.git',source)
    run('git','checkout','--detach',source)
    (path/'internal/web/dist').mkdir(exist_ok=True)
    (path/'internal/web/dist/index.html').touch()
    run('go','build','-buildvcs=false','-o','x-ui','.')
    sudo('mkdir',prefix)
    sudo('install','-m755',str(path/'x-ui'),prefix+'/x-ui')
    sudo('cp','-r',str(root/'dist/connect-hub/bin'),prefix+'/bin')
    sudo('install','-m644',str(path/'x-ui.service.debian'),unit)

sudo('systemctl','daemon-reload')
sudo(prefix+'/x-ui','setting','-listenIP','127.0.0.1','-port','38432','-username','migration','-password',secrets.token_hex(24))
# Reserve a separate subscription endpoint for this fixture. The next
# independent smoke test owns port 2096 and binds without SO_REUSEADDR.
sudo('python3','-c', '''import sqlite3
with sqlite3.connect('/etc/x-ui/x-ui.db') as db:
    db.execute("delete from settings where key='subPort'")
    db.execute("insert into settings(key,value) values ('subPort','38433')")
''')
sudo('systemctl','enable','--now','x-ui')
time.sleep(4)
sudo('systemctl','is-active','x-ui')
before = sudo('cat','/etc/connect-hub/initial-access.txt')


def execute(action,status):
    sudo('systemd-run','--quiet','--collect','--wait','/usr/bin/python3','-I',helper,action)
    result = json.loads(sudo('python3','-I',helper,'status'))
    assert result['history'][0]['status']==status, result['history'][0]['status']
    sudo('systemctl','is-active','connect-hub')


execute('local','verified')
assert sudo('systemctl','show','x-ui','-p','ActiveState','--value')=='inactive'
execute('rollback','rolled-back')
sudo('systemctl','is-active','x-ui')
assert sudo('cat','/etc/connect-hub/initial-access.txt')==before
execute('local','verified')
execute('remove','removed')
sudo('test','-f','/etc/x-ui/x-ui.db')
sudo('test','!','-e',unit)
sudo('test','!','-e',prefix+'/x-ui')
sudo('systemctl','stop','connect-hub')
# Wait out any TIME_WAIT sockets from the packaged Xray API.
import socket
for port in (2053,2096,11111,62789):
    for attempt in range(75):
        try:
            with socket.socket() as sock:
                sock.bind(('127.0.0.1',port))
            break
        except OSError:
            if attempt==74:
                raise
            time.sleep(1)
print('PASS: 3X-UI 3.12.0 service switch, rollback and opt-in removal')
