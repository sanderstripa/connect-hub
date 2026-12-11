#!/usr/bin/env python3
"""Run in a disposable directory containing stable312 (3.12.0) or MIGRATION_SOURCE_BINARY, panel and bin/xray-linux-amd64 + geodata."""
import contextlib
import http.cookiejar
import http.server
import json
import os
import pathlib
import secrets
import shutil
import socket
import subprocess
import tempfile
import threading
import time
import urllib.parse
import urllib.request
import uuid

import migration as m

candidate = pathlib.Path.cwd()

def free_port():
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        return sock.getsockname()[1]

class Fixture(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        payload = b'connect-hub-check' * 1024
        self.send_response(200)
        self.send_header('Content-Length', str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)
    def log_message(self, *args):
        pass

def launch(stack, cmd, directory, env=None):
    log = stack.enter_context((directory / f'{len(list(directory.glob("*.log")))}.log').open('w+'))
    process = subprocess.Popen(cmd, cwd=directory, env=env, stdout=log, stderr=log)
    def stop():
        if process.poll() is None:
            process.terminate()
        try:
            process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()
    stack.callback(stop)
    return process, log

def recv_exact(sock, size):
    data = b''
    while len(data) < size:
        part = sock.recv(size - len(data))
        if not part:
            raise OSError('unexpected eof')
        data += part
    return data

def transfer(socks_port, fixture_port):
    with socket.create_connection(('127.0.0.1', socks_port), timeout=2) as sock:
        sock.sendall(b'\x05\x01\x00')
        assert recv_exact(sock, 2) == b'\x05\x00'
        sock.sendall(b'\x05\x01\x00\x01\x7f\x00\x00\x01' + fixture_port.to_bytes(2, 'big'))
        version, status, _, family = recv_exact(sock, 4)
        assert (version, status) == (5, 0)
        address_length = 4 if family == 1 else 16 if family == 4 else recv_exact(sock, 1)[0]
        recv_exact(sock, address_length + 2)
        sock.sendall(b'GET / HTTP/1.0\r\nHost: localhost\r\n\r\n')
        first = recv_exact(sock, 512)
        assert b'connect-hub-check' in first

with tempfile.TemporaryDirectory(prefix='chr-') as name, contextlib.ExitStack() as stack:
    tmp = pathlib.Path(name)
    bin_dir = tmp / 'bin'
    shutil.copytree(candidate / 'bin', bin_dir)
    state = tmp / 'db'
    state.mkdir()
    logs = tmp / 'logs'
    logs.mkdir()
    env = {**os.environ, 'XUI_DB_FOLDER': str(state),
           'XUI_LOG_FOLDER': str(logs), 'XUI_MAIN_FOLDER': str(candidate),
           'XUI_BIN_FOLDER': str(bin_dir), 'XUI_DB_TYPE': 'sqlite',
           'CONNECT_HUB_INTEGRATIONS_DIR': str(tmp / 'integrations'),
           }
    panel_port = free_port()
    base = f'http://127.0.0.1:{panel_port}/test/'
    password = secrets.token_hex(24)
    binary = str(candidate / os.environ.get('MIGRATION_SOURCE_BINARY','stable312'))
    subprocess.run([binary, 'setting', '-username', 'test', '-password', password,
                    '-port', str(panel_port), '-listenIP', '127.0.0.1',
                    '-webBasePath', '/test/'], cwd=tmp, env=env, check=True,
                    stdout=subprocess.DEVNULL)
    panel, panel_log = launch(stack, [binary], tmp, env)
    cookie = http.cookiejar.CookieJar()
    client = urllib.request.build_opener(urllib.request.ProxyHandler({}), urllib.request.HTTPCookieProcessor(cookie))
    csrf = None

    def api(path, data=None, form=False):
        headers = {'X-CSRF-Token': csrf} if csrf else {}
        body = None
        if data is not None:
            headers['Content-Type'] = 'application/x-www-form-urlencoded' if form else 'application/json'
            body = (urllib.parse.urlencode(data) if form else json.dumps(data)).encode()
        request = urllib.request.Request(base + path, data=body, headers=headers)
        with client.open(request, timeout=10) as response:
            result = json.load(response)
        assert result['success'], (path, result['msg'])
        return result.get('obj')

    try:
        for _ in range(80):
            try:
                csrf = api('csrf-token')
                break
            except OSError:
                time.sleep(.25)
        api('login', {'username': 'test', 'password': password}, form=True)
        csrf = api('csrf-token')
        for _ in range(80):
            if api('panel/api/server/status')['xray']['state'] == 'running':
                break
            time.sleep(.25)

        server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Fixture)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        stack.callback(server.shutdown)
        fixture_port = server.server_port

        template = json.loads(api('panel/api/xray/', {}, form=True))['xraySetting']
        template['outbounds'].append({
            'protocol': 'freedom', 'tag': 'local-fixture',
            'settings': {'finalRules': [{'action': 'allow', 'ip': ['127.0.0.1/32']}, {'action': 'block'}]},
        })
        template['routing']['rules'].insert(0, {
            'type': 'field', 'ip': ['127.0.0.1/32'], 'port': str(fixture_port), 'outboundTag': 'local-fixture',
        })
        api('panel/api/xray/update', {'xraySetting': json.dumps(template),
             'outboundTestUrl': f'http://127.0.0.1:{fixture_port}/'}, form=True)

        xray_port, xray_socks, sudoku_port, sudoku_socks = [free_port() for _ in range(4)]
        user_id = str(uuid.uuid4())
        path = '/local-check'
        xhttp = {'network': 'xhttp', 'security': 'none', 'xhttpSettings': {'path': path, 'mode': 'stream-one'}}
        api('panel/api/inbounds/add', {
            'enable': 'true', 'remark': 'Xray smoke', 'listen': '127.0.0.1', 'port': xray_port,
            'protocol': 'vless', 'expiryTime': 0, 'total': 0, 'up': 0, 'down': 0,
            'settings': json.dumps({'clients': [{'id': user_id, 'email': 'live-xray', 'enable': True,'subId':'abcdefghijklmnop'}],
                                    'decryption': 'none', 'encryption': 'none', 'fallbacks': []}),
            'streamSettings': json.dumps(xhttp),
            'sniffing': json.dumps({'enabled': False}),
        }, form=True)
        xray_client_config = tmp / 'xray-client.json'
        xray_client_config.write_text(json.dumps({
            'log': {'loglevel': 'warning'},
            'inbounds': [{'listen': '127.0.0.1', 'port': xray_socks, 'protocol': 'socks',
                          'settings': {'auth': 'noauth'}}],
            'outbounds': [{'tag': 'vless', 'protocol': 'vless', 'settings': {
                'vnext': [{'address': '127.0.0.1', 'port': xray_port,
                           'users': [{'id': user_id, 'encryption': 'none'}]}]},
                           'streamSettings': xhttp}],
        }))
        launch(stack, [str(candidate/'bin/xray-linux-amd64'), 'run', '-c', str(xray_client_config)], tmp)


        time.sleep(2)
        transfer(xray_socks,fixture_port)
        with m.read(state/'x-ui.db') as d:
            opts=dict(d.execute('select key,value from settings'))
        sub_url='http://127.0.0.1:'+opts.get('subPort','2096')+opts.get('subPath','/sub/')+'abcdefghijklmnop'
        def sub():
            import base64
            response=client.open(urllib.request.Request(sub_url,headers={'User-Agent':'v2rayNG/1.8'}),timeout=4)
            value=response.read()
            if b'vless://' not in value:
                value=base64.b64decode(value)
            assert user_id.encode() in value
            return value
        profile=sub()
        print('before ok')
        m.OLD=state/'x-ui.db'
        m.LEGACY=binary
        m.DATA=tmp/'dest'
        m.DATA.mkdir()
        m.ROOT=m.DATA/'migration'
        m.DB=m.DATA/'connect-hub.db'
        newenv=dict(env,XUI_DB_FOLDER=str(m.DATA))
        newbinary=str(candidate/'panel')
        subprocess.run([newbinary,'setting','-port',str(free_port()),'-listenIP','127.0.0.1','-parallelTest'],
                       env=newenv,cwd=tmp,check=True,stdout=subprocess.DEVNULL)
        (m.DATA/'initial-access.txt').write_text('URL=http://127.0.0.1/\n')
        services={m.SOURCE:panel}
        def control(action,unit):
            if action=='stop' and unit in services:
                services[unit].terminate()
                services[unit].wait(timeout=12)
            if action=='start':
                cmd,environment=(binary,env) if unit==m.SOURCE else (newbinary,newenv)
                services[unit],_=launch(stack,[cmd],tmp,environment)
            if action=='is-active':
                assert services[unit].poll() is None
        m.system=control
        m.state=lambda unit,key:dict(ActiveState='active',UnitFileState='enabled',DropInPaths='')[key]
        m.run('local')
        assert m.history()[0]['status']=='verified'
        transfer(xray_socks,fixture_port)
        assert profile==sub()
        print('after and subscription ok')
        csrf=None
        csrf=api('csrf-token')
        api('login', {'username':'test','password':password},form=True)
        print('login ok')
        m.run('rollback')
        time.sleep(3)
        transfer(xray_socks,fixture_port)
        assert profile==sub()
        print('rollback ok')
    except Exception:
        for log in tmp.glob('*.log'):
            print(log.read_text()[-500:])
        raise
