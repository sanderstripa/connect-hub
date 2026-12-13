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
import http.cookiejar,json,pathlib,ssl,urllib.parse,urllib.request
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
