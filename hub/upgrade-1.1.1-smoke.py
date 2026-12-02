#!/usr/bin/env python3
"""Verify the published 1.1.1 upgrade using disposable databases and synthetic keys."""
import argparse, contextlib, hashlib, http.cookiejar, http.server, json, os, pathlib, runpy, shutil, socket, sqlite3, subprocess, tempfile, threading, time, urllib.parse, urllib.request

root = pathlib.Path(__file__).resolve().parent.parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('baseline', type=pathlib.Path, help='Published v1.1.1 Linux amd64 archive')
parser.add_argument('candidate', type=pathlib.Path, help='Candidate Linux amd64 archive')
parser.add_argument('--postgres-bin', type=pathlib.Path, help='Directory containing initdb and postgres. Omit for SQLite.')
parser.add_argument('--postgres-client-bin', type=pathlib.Path, help='Directory containing pg_dump and pg_restore to verify PostgreSQL backups')
args = parser.parse_args()
if args.postgres_client_bin and not args.postgres_bin:
    parser.error('--postgres-client-bin requires --postgres-bin')
baseline, candidate = args.baseline.resolve(), args.candidate.resolve()
published_sha = '09af69511b83523e9430cd80c038e8dce9ac85b62f97535baca0657eec7ee5a3'
if hashlib.sha256(baseline.read_bytes()).hexdigest() != published_sha:
    parser.error('Baseline checksum does not match the published v1.1.1 Linux archive')
installer = root/'hub/install.sh'
core = root/'dist/test-tools/sudoku'
if not core.is_file():
    parser.error('Prepare the checksum-pinned client with CONNECT_HUB_TEST_CORE=0 python3 hub/prepare-test-engines.py')
mode = 'postgres' if args.postgres_bin else 'sqlite'

def port():
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        return sock.getsockname()[1]
def wait_tcp(p, process):
    for _ in range(100):
        if process.poll() is not None:
            raise RuntimeError(f'exit {process.returncode}')
        try:
            with socket.create_connection(('127.0.0.1',p),timeout=.1):
                return
        except OSError:
            time.sleep(.05)
    raise RuntimeError('listener not ready')
def stop(process):
    process.terminate()
    process.wait(timeout=20)
class Fixture(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b'connect-hub-real-xray')
    def log_message(self, *_):
        pass
with tempfile.TemporaryDirectory(prefix=f'hub-migration-{mode}-') as td, contextlib.ExitStack() as stack:
    td=pathlib.Path(td)
    log=stack.enter_context((td/'migration.log').open('w+'))
    env={**{k:v for k,v in os.environ.items() if not k.startswith(('XUI_', 'CONNECT_HUB_'))},'CONNECT_HUB_PREFIX':str(td/'app'),'CONNECT_HUB_DATA':str(td/'data'),'CONNECT_HUB_LOGS':str(td/'logs'),'CONNECT_HUB_LISTEN':'127.0.0.1','CONNECT_HUB_HOST':'127.0.0.1'}
    fixture=stack.enter_context(http.server.ThreadingHTTPServer(('127.0.0.1',0),Fixture))
    threading.Thread(target=fixture.serve_forever,daemon=True).start()
    stack.callback(fixture.shutdown)
    def install(archive, update=False, check=True, checksum=None, environment=None):
        checksum=checksum or hashlib.sha256(archive.read_bytes()).hexdigest()
        return subprocess.run(['bash',installer,'--package',archive,'--sha256',checksum,'--no-service']+(['--update'] if update else []),env=environment or env,check=check,stdout=log,stderr=log)
    install(baseline)
    creds=dict(line.split('=',1) for line in (td/'data/initial-access.txt').read_text().splitlines())
    base=creds['URL']
    panel_port=urllib.parse.urlparse(base).port
    bindir=td/'app/current/bin'
    binary=td/'app/current/connect-hub'
    env.update(XUI_DB_FOLDER=str(td/'data'),XUI_LOG_FOLDER=str(td/'logs'),XUI_BIN_FOLDER=str(bindir),XUI_MAIN_FOLDER=str(td/'app/current'),CONNECT_HUB_INTEGRATIONS_DIR=str(td/'data/integrations'))
    if mode=='postgres':
        pg_port=port()
        pg_bin=args.postgres_bin.resolve()
        pg_data=td/'postgres'
        subprocess.run([pg_bin/'initdb','-D',pg_data,'-U','hub_lab','--no-locale','-E','UTF8','-A','trust'],env=env,stdout=log,stderr=log,check=True)
        pg_process=subprocess.Popen([pg_bin/'postgres','-D',pg_data,'-h','127.0.0.1','-p',str(pg_port),'-c','unix_socket_directories='],stdout=log,stderr=log)
        stack.callback(stop,pg_process)
        wait_tcp(pg_port,pg_process)
        dsn=f'postgres://hub_lab@127.0.0.1:{pg_port}/postgres?sslmode=disable'
        env.update(XUI_DB_TYPE='postgres',XUI_DB_DSN=dsn)
        if args.postgres_client_bin:
            env['PATH']=str(args.postgres_client_bin.resolve())+os.pathsep+env['PATH']
        (td/'data/panel.env').write_text(f'XUI_DB_TYPE=postgres\nXUI_DB_DSN={dsn}\n')
        subprocess.run([binary,'setting','-username',creds['USERNAME'],'-password',creds['PASSWORD'],'-port',str(panel_port),'-listenIP','127.0.0.1','-webBasePath',urllib.parse.urlparse(base).path,'-parallelTest'],env=env,stdout=log,stderr=log,check=True)
        (td/'data/connect-hub.db').unlink()
    @contextlib.contextmanager
    def panel():
        proc=subprocess.Popen([binary],cwd=td/'app/current',env=env,stdout=log,stderr=log)
        try:
            wait_tcp(panel_port,proc)
            jar=http.cookiejar.CookieJar()
            client=urllib.request.build_opener(urllib.request.ProxyHandler({}),urllib.request.HTTPCookieProcessor(jar))
            def request(path,payload=None,token=None,json_body=False,raw=False):
                headers={}
                if token:
                    headers['X-CSRF-Token']=token
                if json_body:
                    headers['Content-Type']='application/json'
                    data=json.dumps(payload).encode()
                else:
                    data=urllib.parse.urlencode(payload).encode() if payload is not None else None
                with client.open(urllib.request.Request(base+path,data=data,headers=headers),timeout=10) as response:
                    return response.read() if raw else json.load(response)
            token=request('csrf-token')['obj']
            assert request('login',{'username':creds['USERNAME'],'password':creds['PASSWORD']},token)['success']
            yield request,request('csrf-token')['obj']
        finally:
            stop(proc)
    def snapshot(request):
        result=request('panel/api/inbounds/list')
        assert result['success'], result.get('msg')
        def canonical(v):
            return json.loads(v) if isinstance(v,str) else v
        return [{key:canonical(row[key]) if key in ('settings','streamSettings','sniffing') and row[key] else row[key] for key in ('id','remark','port','protocol','listen','enable','expiryTime','settings','streamSettings','sniffing')} for row in result['obj']]
    try:
        with panel() as (request,csrf):
            suite=runpy.run_path(str(root/'hub/sudoku-inbounds-smoke.py'))['run']
            a,b,laptop,laptop_cfg,tablet_cfg,phone_cfg,check=suite(request,csrf,core,td,fixture.server_port,lambda name:print('BASELINE:',name,flush=True))
            before=snapshot(request)
            if mode=='sqlite':
                backup=request('panel/api/server/getDb',raw=True)
                assert backup.startswith(b'SQLite format 3')
            elif args.postgres_client_bin:
                backup=request('panel/api/server/getDb',raw=True)
                assert backup.startswith(b'PGDMP')
                dump=td/'database.dump'
                dump.write_bytes(backup)
            print(f'PASS created native Sudoku rows using released 1.1.1 on {mode}',flush=True)
        old=(td/'app/current').resolve()
        assert install(candidate,update=True,check=False,checksum='0'*64).returncode
        assert (td/'app/current').resolve()==old
        # Deliver TERM immediately after the atomic link switch, before the
        # update can proceed. Only this test subprocess sees the wrapper.
        shim_dir=td/'bin'
        shim_dir.mkdir()
        shim=shim_dir/'mv'
        shim.write_text('''#!/usr/bin/env bash
set -eu
"$HUB_TEST_REAL_MV" "$@"
if [[ ${2:-} == "$CONNECT_HUB_PREFIX/current.new" ]]; then
    kill -TERM "$PPID"
fi
''')
        shim.chmod(0o700)
        interrupt_env={**env,'PATH':str(shim_dir)+os.pathsep+env['PATH'],
                       'HUB_TEST_REAL_MV':shutil.which('mv')}
        interrupted=install(candidate,update=True,check=False,environment=interrupt_env)
        assert interrupted.returncode==143
        assert (td/'app/current').resolve()==old
        with panel() as (request,_):
            assert snapshot(request)==before
        print(f'PASS {mode}: interrupted activation rolled back and original data remained available',flush=True)
        install(candidate,update=True)
        new=(td/'app/current').resolve()
        assert new!=old
        for boot in range(2):
            with panel() as (request,csrf):
                assert snapshot(request)==before
                for _ in range(80):
                    restored=request('panel/hub/api/sudoku/inbounds')['obj']
                    if len(restored)==2 and all(inbound['status']['running'] for inbound in restored):
                        break
                    time.sleep(.25)
                else:
                    raise RuntimeError('native inbounds did not restart')
                def export(inbound,device):
                    return request(f'panel/hub/api/sudoku/inbounds/{inbound}/devices/{device}/export',{},csrf,json_body=True)['obj']['config']
                assert export(a,laptop)['key']==laptop_cfg['key']
                check(laptop_cfg)
                check(tablet_cfg,udp=True)
                check(phone_cfg,False)
            print(f'PASS {mode} boot {boot+1}: saved records, TCP/UDP and denied revoked key',flush=True)
        if mode=='sqlite':
            assert list((td/'app/backups').glob('*/data/connect-hub.db'))
        else:
            assert not (td/'data/connect-hub.db').exists()
            if args.postgres_client_bin:
                restore=args.postgres_client_bin.resolve()/'pg_restore'
                subprocess.run([restore,'--single-transaction','--clean','--if-exists','--no-owner',
                                '--no-acl','--dbname',dsn,dump],env=env,stdout=log,stderr=log,check=True)
                with panel() as (request,_):
                    assert snapshot(request)==before
                print('PASS PostgreSQL archive restored with original inbound records',flush=True)
    except Exception as exc:
        log.seek(0)
        tail=log.read()[-8000:].replace(creds['PASSWORD'],'[fixture password]')
        raise RuntimeError(f'{mode} upgrade smoke failed. Panel/installer output:\n{tail}') from exc
