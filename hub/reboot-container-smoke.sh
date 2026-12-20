#!/usr/bin/env bash
# Real init/service reboot inside an isolated container, never on the hosted runner.
set -euo pipefail
[[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_ENVIRONMENT:-} == github-hosted ]] || { echo 'Disposable hosted runner required'; exit 1; }
root=$(cd "$(dirname "$0")/.." && pwd)
name=connect-hub-reboot-fixture-$$
image=connect-hub-reboot-fixture:ci
trap 'docker logs "$name" 2>/dev/null | tail -80 || true; docker rm -f "$name" >/dev/null 2>&1 || true' EXIT
docker build -t "$image" - <<'DOCKER'
FROM debian:13
ENV container=docker DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends systemd systemd-sysv dbus openssh-server python3 python3-apt curl openssl ca-certificates iproute2 procps kmod util-linux && systemctl enable ssh
CMD ["/sbin/init"]
DOCKER
docker run -d --name "$name" --privileged --cgroupns=private --restart=always --tmpfs /run --tmpfs /run/lock -v "$root:/fixture:ro" "$image"
for _ in {1..60};do
 if docker exec "$name" systemctl is-active --quiet ssh;then break;fi
 sleep 1
done
docker exec "$name" systemctl is-active --quiet ssh
digest=$(awk '$2=="connect-hub-linux-amd64.tar.gz" {print $1}' "$root/dist/SHA256SUMS")
docker exec "$name" env CONNECT_HUB_TLS_MODE=selfsigned CONNECT_HUB_LISTEN=127.0.0.1 CONNECT_HUB_HOST=127.0.0.1 bash /fixture/hub/install.sh --package /fixture/dist/connect-hub-linux-amd64.tar.gz --sha256 "$digest"
docker exec "$name" systemctl is-active --quiet connect-hub
docker exec "$name" touch /run/reboot-required
before=$(docker inspect -f '{{.RestartCount}}' "$name")
docker exec -i "$name" python3 - <<'PY'
# Authenticated browser-equivalent request; explicit confirmation is mandatory.
import http.cookiejar,json,pathlib,secrets,socket,ssl,time,urllib.parse,urllib.request,uuid
creds=dict(line.split('=',1) for line in pathlib.Path('/etc/connect-hub/initial-access.txt').read_text().splitlines())
opener=urllib.request.build_opener(urllib.request.ProxyHandler({}),urllib.request.HTTPSHandler(context=ssl.create_default_context(cafile='/opt/connect-hub/tls/fullchain.pem')),urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
token=None
def api(path,body=None,form=False):
    headers={'X-CSRF-Token':token} if token else {}
    data=None
    if body is not None:
        headers['Content-Type']='application/x-www-form-urlencoded' if form else 'application/json'
        data=(urllib.parse.urlencode(body) if form else json.dumps(body)).encode()
    return json.load(opener.open(urllib.request.Request(creds['LOCAL_URL']+path,data=data,headers=headers),timeout=20))
token=api('csrf-token')['obj']
assert api('login',{'username':creds['USERNAME'],'password':creds['PASSWORD']},True)['success']
token=api('csrf-token')['obj']
# Exercise the actual independently packaged MTG releases without touching
# any production inbounds. First choose a previous compatible release, then
# restore the bundled version through the same authenticated updater.
with socket.socket() as sock:
    sock.bind(('127.0.0.1',0))
    mtg_port=sock.getsockname()[1]
domain='www.cloudflare.com'
secret='ee'+secrets.token_hex(16)+domain.encode().hex()
client={'id':str(uuid.uuid4()),'email':'update-mtg-fixture','enable':True,'limitIp':0,'totalGB':0,'expiryTime':0,'subId':secrets.token_hex(8),'secret':secret}
inbound={'enable':True,'remark':'Independent MTG update fixture','protocol':'mtproto','port':mtg_port,'listen':'127.0.0.1','settings':json.dumps({'clients':[client],'fakeTlsDomain':domain,'routeThroughXray':False}),'streamSettings':'{}','sniffing':'{"enabled":false}','shareAddrStrategy':'custom','shareAddr':'127.0.0.1','trafficReset':'never','trafficResetDay':1}
assert api('panel/api/inbounds/add',inbound)['success']
for _ in range(30):
    try:
        with socket.create_connection(('127.0.0.1',mtg_port),timeout=1):
            break
    except OSError:
        time.sleep(1)
else:
    raise AssertionError('MTG fixture listener not ready')
catalog=api('panel/hub/api/updates/core/mtg')['obj']
versions={item['version'] for item in catalog}
assert {'v1.16.1','v1.17.0'} <= versions,versions

def update_mtg(version):
    started=api('panel/hub/api/updates/core',{'kind':'mtg','version':version,'confirm':True})
    assert started['success'],started
    for _ in range(120):
        try:
            job=api('panel/hub/api/updates/core-status')['obj']
            if job.get('version')==version and job.get('state') in ('success','failed'):
                assert job['state']=='success',job
                current=api('panel/hub/api/updates/inventory')['obj']
                assert any(c['id']=='mtg' and c.get('version')==version.lstrip('v') for c in current['components'])
                rows=api('panel/api/inbounds/list')['obj']
                fixture=next(row for row in rows if row['protocol']=='mtproto' and row['port']==mtg_port)
                settings=json.loads(fixture['settings']) if isinstance(fixture['settings'],str) else fixture['settings']
                assert settings['clients'][0]['secret']==secret
                with socket.create_connection(('127.0.0.1',mtg_port),timeout=5):
                    pass
                return
        except (OSError,urllib.error.URLError):
            pass
        time.sleep(2)
    raise AssertionError('Independent MTG update did not finish')

update_mtg('v1.16.1')
update_mtg('v1.17.0')
print('PASS: independently installed MTG previous and current official builds with preserved panel login')

# The native bundle includes a listen-address patch not guaranteed by any
# external reference client. Build a byte-distinct compatible fixture from
# the actual packaged native core and exercise the complete installer/rollback
# path. Only release retrieval is substituted; architecture, digest, private
# namespace probe, restart, listener validation and file operations are real.
import hashlib,io,tarfile,sys
sys.path.insert(0,'/fixture/hub')
import core_updates
from unittest.mock import patch
with socket.socket() as sock:
    sock.bind(('127.0.0.1',0))
    sudoku_port=sock.getsockname()[1]
sudoku_base='panel/hub/api/sudoku/inbounds'
def sudoku_api(path,body):
    result=api(sudoku_base+path,body)
    assert result['success'],result.get('msg')
    return result['obj']
inbound_id=sudoku_api('',{'name':'Independent Sudoku update fixture','host':'127.0.0.1','port':sudoku_port,'aead':'chacha20-poly1305','table':'prefer_ascii'})['id']
device_id=sudoku_api('/'+inbound_id+'/devices',{'name':'fixture-device'})['id']
original_key=sudoku_api('/'+inbound_id+'/devices/'+device_id+'/export',{})['config']['key']
sudoku_api('/'+inbound_id+'/start',{})
for _ in range(30):
    try:
        with socket.create_connection(('127.0.0.1',sudoku_port),timeout=1):
            break
    except OSError:
        time.sleep(1)
else:
    raise AssertionError('Sudoku fixture listener not ready')
current=pathlib.Path('/opt/connect-hub/current/bin/sudoku-linux-amd64')
original=current.read_bytes()

def install_sudoku_fixture(version,binary):
    stream=io.BytesIO()
    with tarfile.open(fileobj=stream,mode='w:gz') as archive:
        item=tarfile.TarInfo('sudoku')
        item.size=len(binary)
        archive.addfile(item,io.BytesIO(binary))
    payload=stream.getvalue()
    fixture={'version':version,'url':'fixture','sha256':hashlib.sha256(payload).hexdigest(),'prerelease':True}
    with patch.object(core_updates,'catalog',return_value=[fixture]), patch.object(core_updates,'request',return_value=io.BytesIO(payload)):
        assert core_updates.install('sudoku',version)==0, json.loads((core_updates.PREFIX/'core-update-state.json').read_text())
    assert current.read_bytes()==binary
    assert current.with_name('sudoku.sha256').read_text()==hashlib.sha256(binary).hexdigest()
    assert sudoku_api('/'+inbound_id+'/devices/'+device_id+'/export',{})['config']['key']==original_key
    with socket.create_connection(('127.0.0.1',sudoku_port),timeout=5):
        pass

install_sudoku_fixture('core-v0.7.2-fixture',original+b'\nconnect-hub-compatible-test-fixture')
install_sudoku_fixture('core-v0.7.1',original)
print('PASS: compatible native Sudoku fixture independent installation and restoration')
try:
    api('panel/hub/api/updates/system',{'action':'reboot','confirm':False})
    raise AssertionError('Unconfirmed reboot was accepted')
except urllib.error.HTTPError as e:
    assert e.code == 400
assert api('panel/hub/api/updates/system',{'action':'reboot','confirm':True})['success']
PY
for _ in {1..120};do
 after=$(docker inspect -f '{{.RestartCount}}' "$name")
 if [[ "$after" -gt "$before" ]] && docker exec "$name" systemctl is-active --quiet connect-hub;then
  if docker exec "$name" python3 -c 'import json;d=json.load(open("/opt/connect-hub/system-update-state.json"));assert d["state"] == "success" and d["checks"]["connect-hub"] and d["checks"]["ssh"] and d["checks"]["networkComponents"]';then
   echo 'PASS: confirmed reboot restarted isolated init and recovered panel, SSH and network checks'
   exit 0
  fi
 fi
 sleep 2
done
docker exec "$name" cat /opt/connect-hub/system-update-state.json || true
exit 1
