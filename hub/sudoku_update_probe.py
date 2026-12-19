#!/usr/bin/env python3
"""Executed only inside a private network namespace by the core update worker."""
import json
import os
import pathlib
import pwd
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request


def probe(candidate):
    subprocess.run(['/usr/sbin/ip', 'link', 'set', 'lo', 'up'], check=True)
    account = pwd.getpwnam('connect-hub')
    with tempfile.TemporaryDirectory(prefix='sudoku-probe-') as tmp:
        directory = pathlib.Path(tmp)
        os.chown(directory, account.pw_uid, account.pw_gid)
        kwargs = {'user': account.pw_uid, 'group': account.pw_gid, 'cwd': tmp}
        key_output = subprocess.check_output([candidate, '-keygen'], stderr=subprocess.STDOUT, text=True, timeout=10, **kwargs)
        public = next(line.rsplit(':', 1)[1].strip() for line in key_output.splitlines() if 'Master Public Key:' in line)
        with socket.socket() as s:
            s.bind(('127.0.0.1', 0))
            port = s.getsockname()[1]
        with socket.socket() as s:
            s.bind(('127.0.0.1', 0))
            api_port = s.getsockname()[1]
        api_secret = 'connect-hub-probe-controller-secret'
        config = directory / 'server.json'
        config.write_text(json.dumps({'mode': 'server', 'transport': 'tcp', 'listen_address': '127.0.0.1', 'local_port': port, 'key': public, 'aead': 'chacha20-poly1305', 'ascii': 'prefer_ascii', 'external_controller': f'127.0.0.1:{api_port}', 'secret': api_secret, 'users': [{'key': '0000000000000000', 'blocked': True}]}))
        os.chown(config, account.pw_uid, account.pw_gid)
        env = {'PATH': '/usr/bin:/bin', 'SUDOKU_STATS_PATH': str(directory / 'stats.json'), 'SUDOKU_POLICY_PATH': str(directory / 'policy.json'), 'SUDOKU_CONTROL_SOCKET': str(directory / 'control.sock')}
        proc = subprocess.Popen([candidate, '-c', str(config)], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, **kwargs)
        try:
            for _ in range(50):
                if proc.poll() is not None:
                    raise RuntimeError('Sudoku candidate failed startup')
                if (directory / 'control.sock').exists():
                    break
                time.sleep(.1)
            # Refuse a core that silently ignores the standard inbound listen address.
            target = f'0100007F:{port:04X}'
            tcp = pathlib.Path('/proc/net/tcp').read_text().splitlines()[1:]
            if not any(row.split()[1] == target and row.split()[3] == '0A' for row in tcp):
                raise RuntimeError('Sudoku candidate lacks native listen-address compatibility')
            with socket.socket(socket.AF_UNIX) as s:
                s.settimeout(2)
                s.connect(str(directory / 'control.sock'))
                s.sendall(b'GET /v1/state HTTP/1.0\r\nHost: localhost\r\n\r\n')
                response = b''
                while chunk := s.recv(65536):
                    response += chunk
                    if len(response) > 1024 * 1024:
                        raise RuntimeError('Invalid access-control response')
            header, body = response.split(b'\r\n\r\n', 1)
            if b' 200 ' not in header or json.loads(body).get('api_version') != 1:
                raise RuntimeError('Sudoku candidate lacks compatible access-control API')
            base = f'http://127.0.0.1:{api_port}'
            try:
                urllib.request.urlopen(base+'/version', timeout=2).close()
                raise RuntimeError('Sudoku controller accepted unauthenticated access')
            except urllib.error.HTTPError as error:
                if error.code != 401: raise
            for endpoint in ('version', 'traffic', 'memory', 'users'):
                request = urllib.request.Request(base+'/'+endpoint, headers={'Authorization': 'Bearer '+api_secret})
                with urllib.request.urlopen(request, timeout=3) as response:
                    snapshot = json.loads(response.readline(1<<20))
                    if not isinstance(snapshot, dict):raise RuntimeError('Invalid controller response')
        finally:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit('Expected candidate executable')
    probe(sys.argv[1])
