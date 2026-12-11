#!/usr/bin/env python3
"""Disposable hosted-runner test: real root service and failed update rollback."""
import hashlib,io,json,pathlib,ssl,subprocess,tarfile,tempfile,time,urllib.request
root=pathlib.Path(__file__).resolve().parent.parent
archive=root/'dist/connect-hub-linux-amd64.tar.gz'
def run(*args,check=True):return subprocess.run(args,check=check,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
def install(path,update=False):
 return run('sudo','env','CONNECT_HUB_TLS_MODE=selfsigned','CONNECT_HUB_LISTEN=127.0.0.1','CONNECT_HUB_HOST=127.0.0.1','bash',str(root/'hub/install.sh'),'--package',str(path),'--sha256',hashlib.sha256(path.read_bytes()).hexdigest(),*(['--update']if update else []),check=False)
# Simulate a foreign unit outside /etc: the installer must not shadow it.
foreign=pathlib.Path('/run/systemd/system/connect-hub.service')
assert run('systemctl','show','connect-hub.service','-p','LoadState','--value',check=False).stdout.strip()=='not-found'
with tempfile.NamedTemporaryFile(mode='w',suffix='.service') as unit:
 unit.write('[Service]\nExecStart=/bin/false\n');unit.flush()
 run('sudo','cp',unit.name,str(foreign))
 try:
  run('sudo','systemctl','daemon-reload')
  refused=install(archive);assert refused.returncode!=0
  assert not pathlib.Path('/opt/connect-hub').exists()
  assert run('sudo','cat',str(foreign)).stdout=='[Service]\nExecStart=/bin/false\n'
  print('PASS: foreign vendor/runtime service is refused without replacement',flush=True)
 finally:
  run('sudo','rm','--',str(foreign));run('sudo','systemctl','daemon-reload')
r=install(archive)
if r.returncode:raise AssertionError('systemd installation failed: '+r.stderr)
try:
 assert run('sudo','systemctl','is-active','connect-hub').stdout.strip()=='active'
 assert run('sudo','systemctl','show','connect-hub','-p','User','--value').stdout.strip()=='root'
 old=run('sudo','readlink','-f','/opt/connect-hub/current').stdout.strip()
 access=run('sudo','cat','/etc/connect-hub/initial-access.txt').stdout
 credentials=dict(line.split('=',1)for line in access.splitlines())
 assert credentials['URL'].startswith('https://')
 certificate=run('sudo','cat','/opt/connect-hub/tls/fullchain.pem').stdout
 context=ssl.create_default_context(cadata=certificate)
 client=urllib.request.build_opener(urllib.request.ProxyHandler({}),urllib.request.HTTPSHandler(context=context))
 assert b'Connect. Hub' in client.open(credentials['LOCAL_URL'],timeout=10).read()
 assert run('sudo','systemctl','is-active','connect-hub-cert-renew.timer').stdout.strip()=='active'
 assert 'CONNECT HUB' in r.stdout and 'Username /' in r.stdout and 'Password /' in r.stdout
 menu_status=run('sudo','bash','/usr/local/bin/connect-hub','status',check=False)
 assert menu_status.returncode==0,menu_status.stderr[-2000:]
 print('PASS: actual HTTPS, SAN verification using the explicit test certificate, own renewal timer and readable installer summary',flush=True)
 print('PASS: native systemd service runs as root, matching upstream 3x-ui',flush=True)
 if __import__('os').environ.get('RUNNER_ENVIRONMENT') == 'github-hosted':
  import http.cookiejar, urllib.parse
  run('sudo','apt-get','update')
  run('sudo','apt-get','install','-y','openssh-server')
  run('sudo','systemctl','start','ssh')
  jar=http.cookiejar.CookieJar()
  session=urllib.request.build_opener(urllib.request.ProxyHandler({}),urllib.request.HTTPSHandler(context=context),urllib.request.HTTPCookieProcessor(jar))
  def api(path, body=None, token=None):
   headers={'X-CSRF-Token':token} if token else {}
   if path=='login':
    data=urllib.parse.urlencode(body).encode()
   elif body is not None:
    data=json.dumps(body).encode()
    headers['Content-Type']='application/json'
   else:data=None
   req=urllib.request.Request(credentials['LOCAL_URL']+path,data,headers)
   with session.open(req,timeout=180) as resp:
    response=json.load(resp)
    assert response['success'],path
    return response.get('obj')
  api('login',dict(username=credentials['USERNAME'],password=credentials['PASSWORD']),api('csrf-token'))
  token=api('csrf-token')
  def manage(action,**params):
   result=api('panel/hub/api/security/fail2ban',dict(action=action,**params),token)
   assert 'error' not in result,result
   return result
  assert manage('install')['ssh']
  ip='192.0.2.55'
  assert ip in manage('ban',ip=ip,confirm=True)['bans']
  assert api('panel/hub/api/security?mode=overview')['fail2ban']['current']>=1
  assert ip not in manage('unban',ip=ip)['bans']
  print('PASS: authenticated native Fail2ban installation, ban, overview and unban',flush=True)
 run('sudo','mkdir','-p','/opt/connect-hub/tls/manual-test')
 run('sudo','cp','/opt/connect-hub/tls/fullchain.pem','/opt/connect-hub/tls/manual-test/fullchain.pem')
 run('sudo','cp','/opt/connect-hub/tls/privkey.pem','/opt/connect-hub/tls/manual-test/privkey.pem')
 run('sudo','/opt/connect-hub/current/connect-hub','setting','-webCert','/opt/connect-hub/tls/manual-test/fullchain.pem','-webCertKey','/opt/connect-hub/tls/manual-test/privkey.pem')
 run('sudo','bash','/opt/connect-hub/current/hub/renew.sh')
 custom=run('sudo','/opt/connect-hub/current/connect-hub','setting','-getCert','true').stdout
 assert 'cert: /opt/connect-hub/tls/manual-test/fullchain.pem' in custom
 run('sudo','/opt/connect-hub/current/connect-hub','setting','-webCert','/opt/connect-hub/tls/fullchain.pem','-webCertKey','/opt/connect-hub/tls/privkey.pem')
 print('PASS: renewal retains the operator-selected certificate instead of switching paths',flush=True)
 unchanged=install(archive,True)
 assert unchanged.returncode==0,unchanged.stderr
 assert run('sudo','cat','/etc/connect-hub/initial-access.txt').stdout==access
 assert run('sudo','readlink','-f','/opt/connect-hub/current').stdout.strip()==old
 print('PASS: updating the active revision is a successful no-op preserving access',flush=True)
 with tempfile.TemporaryDirectory(prefix='hub-failed-update-') as td:
  broken=pathlib.Path(td)/'broken.tar.gz'
  with tarfile.open(archive) as source,tarfile.open(broken,'w:gz') as dest:
   for member in source.getmembers():
    stream=source.extractfile(member)if member.isfile()else None
    if member.name=='connect-hub/BUILD.json':
     b=json.dumps({**json.load(stream),'revision':'a'*40}).encode();member.size=len(b);stream=io.BytesIO(b)
    elif member.name=='connect-hub/connect-hub':
     b=b'#!/bin/sh\nexit 42\n';member.size=len(b);member.mode=0o755;stream=io.BytesIO(b)
    dest.addfile(member,stream)
  failed=install(broken,True);assert failed.returncode!=0,'broken update unexpectedly succeeded'
  assert run('sudo','readlink','-f','/opt/connect-hub/current').stdout.strip()==old,'old binary was not restored'
  assert run('sudo','cat','/etc/connect-hub/initial-access.txt').stdout==access,'credentials were not preserved'
  for _ in range(20):
   if run('sudo','systemctl','is-active','connect-hub',check=False).stdout.strip()=='active':break
   time.sleep(.25)
  else:raise AssertionError('old service did not recover')
  assert run('sudo','find','/opt/connect-hub/backups','-type','d','-name','failed-data').stdout.strip(),'failed data was not retained'
  print('PASS: failed real service update restores prior binary/data and retains backup plus failed data',flush=True)
 # Run the destructive fixture before the ordinary clean reinstall. The web
 # update check needs fresh Hub credentials, never the source password.
 if __import__('os').environ.get('RUNNER_ENVIRONMENT') == 'github-hosted':
  subprocess.run(['python3',str(root/'hub/migration-systemd.py')],check=True)
 removed=subprocess.run(['sudo','bash','/usr/local/bin/connect-hub','uninstall'],input='y\n',text=True,capture_output=True)
 assert removed.returncode==0,removed.stderr[-2000:]
 assert not pathlib.Path('/opt/connect-hub').exists() and not pathlib.Path('/etc/connect-hub').exists()
 assert run('sudo','find','/var/backups/connect-hub','-name','connect-hub.db').stdout.strip()
 reinstalled=install(archive);assert reinstalled.returncode==0,reinstalled.stderr[-2000:]
 assert run('sudo','systemctl','is-active','connect-hub').stdout.strip()=='active'
 assert run('sudo','cat','/etc/connect-hub/initial-access.txt').stdout!=access
 print('PASS: ordinary menu uninstall retains all data, then a clean reinstall succeeds without importing it',flush=True)
finally:
 run('sudo','systemctl','stop','connect-hub',check=False)

