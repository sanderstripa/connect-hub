#!/usr/bin/env bash
# Connect Hub installer, added 2026-10-23. GPL-3.0.
set -Eeuo pipefail
umask 077
package= checksum= update=0 service=1 migrate_legacy=no migration_complete=0
prefix=${CONNECT_HUB_PREFIX:-/opt/connect-hub}
data=${CONNECT_HUB_DATA:-/etc/connect-hub}
logs=${CONNECT_HUB_LOGS:-/var/log/connect-hub}
listen=${CONNECT_HUB_LISTEN:-0.0.0.0}
while (($#)); do
 case "$1" in
  --package) package=$2;shift 2;; --sha256) checksum=$2;shift 2;;
  --update) update=1;shift;; --no-service) service=0;shift;;
  *) echo "Usage: install.sh --package ARCHIVE --sha256 SHA256 [--update] [--no-service]" >&2;exit 2;;
 esac
done
die(){ echo "Connect Hub: $*" >&2;exit 1; }
[[ $listen == 0.0.0.0 || $listen == 127.0.0.1 ]] || die 'CONNECT_HUB_LISTEN must be 0.0.0.0 or 127.0.0.1'
[[ $(uname -s) == Linux ]] || die 'Linux is required'
for tool in python3 openssl curl sha256sum realpath;do command -v "$tool" >/dev/null || die "Required tool missing: $tool";done
if ((service));then for tool in systemctl useradd;do command -v "$tool" >/dev/null || die "Required tool missing: $tool";done;fi
[[ $service == 0 || $EUID == 0 ]] || die 'Run as root for systemd installation'
if ((service)) && ((!update)) && id connect-hub >/dev/null 2>&1;then die 'An existing connect-hub account will not be adopted';fi
if ((service)) && ((!update));then
 load_state=$(systemctl show connect-hub.service -p LoadState --value || true)
 [[ $load_state == not-found ]] || die 'An existing connect-hub service will not be adopted'
fi
[[ -n $package && $checksum =~ ^[a-fA-F0-9]{64}$ ]] || die 'A built Connect Hub package and its SHA-256 are required; see the GitHub Actions build artifacts'
for dir in "$prefix" "$data" "$logs"; do
 [[ $dir =~ ^/[a-zA-Z0-9_./-]+$ && $dir != / && $dir != /etc && $dir != /opt && $dir != /var && $dir != /var/log && $dir != *..* && ! -L $dir ]] || die 'Use dedicated absolute directories without symlinks'
 [[ $(realpath -m "$dir") == "$dir" ]] || die 'Parent directory symlinks are not supported'
done
for a in "$prefix" "$data" "$logs";do
 for b in "$prefix" "$data" "$logs";do
  [[ $a == "$b" || $a != "$b/"* ]] || die 'Managed directories must not contain each other'
 done
done
[[ $prefix != "$data" && $prefix != "$logs" && $data != "$logs" ]] || die 'Installation, data and log directories must be distinct'
if ((service)) && [[ -e /etc/systemd/system/connect-hub.service ]] && ! grep -q '^# Managed by Connect Hub$' /etc/systemd/system/connect-hub.service;then die 'An unowned connect-hub.service already exists';fi
if ((update)); then
 [[ -L $prefix/current && -f $data/.connect-hub-owned ]] || die 'No managed Connect Hub installation found; no foreign installation will be adopted'
else
 [[ ! -e $prefix && ! -e $data && ! -e $logs ]] || die 'Fresh installation refuses existing destination directories; use --update only for Connect Hub'
fi
printf '%s  %s\n' "$checksum" "$package" | sha256sum --check --status || die 'Package checksum mismatch'
# Serialize updates and scheduled maintenance.
if ((update)); then
 exec 9>"$prefix/storage.lock"
 flock -n 9 || die 'Storage maintenance or update already running'
fi
# The update center uses the distribution's python3-apt bindings to identify
# trusted security origins. Existing 1.2.5 installations may not have them.
if ((service)) && command -v apt-get >/dev/null && ! /usr/bin/python3 -I -c 'import apt' >/dev/null 2>&1;then
 DEBIAN_FRONTEND=noninteractive apt-get -o DPkg::Lock::Timeout=60 --no-remove -y install python3-apt
fi
# Check extraction and destination separately, including the uncompressed data backup.
python3 - "$package" "$prefix" "$data" <<'SPACE'
import os, pathlib, shutil, sys, tarfile
archive,prefix,data=map(pathlib.Path,sys.argv[1:])
with tarfile.open(archive) as t:
 required=sum(m.size for m in t if m.isfile())
def existing(p):
 while not p.exists(): p=p.parent
 return p
dest=existing(prefix)
temp=pathlib.Path(os.environ.get('TMPDIR','/tmp'))
backup=sum(p.stat().st_size for p in data.rglob('*') if p.is_file() and not p.is_symlink()) if data.exists() else 0
need=required+2*backup+16*1024*1024
if dest.stat().st_dev==temp.stat().st_dev: need+=required
if shutil.disk_usage(dest).free<need or shutil.disk_usage(temp).free<required:
 raise SystemExit('Insufficient space for verified update and rollback backup')
SPACE
tmp=$(mktemp -d /tmp/connect-hub-install.XXXXXXXX);touch "$tmp/.connect-hub-temporary";trap 'rm -rf -- "$tmp"' EXIT
# Do not extract arbitrary paths or symlinks from an archive supplied to root.
python3 - "$package" "$tmp" <<'PY'
import pathlib,shutil,sys,tarfile
with tarfile.open(sys.argv[1]) as t:
 for m in t.getmembers():
  p=pathlib.PurePosixPath(m.name)
  if p.is_absolute() or '..' in p.parts or not p.parts or p.parts[0]!='connect-hub' or not(m.isfile() or m.isdir()):raise SystemExit('Unsafe package member')
 # Validated regular files/directories only; no archive links or special modes.
 # Avoid requiring Python 3.12's extraction-filter API on Debian 12/Ubuntu 22.
 for m in t.getmembers():
  dest=pathlib.Path(sys.argv[2]).joinpath(*pathlib.PurePosixPath(m.name).parts)
  if m.isdir():dest.mkdir(parents=True,exist_ok=True);dest.chmod(0o755)
  else:
   dest.parent.mkdir(parents=True,exist_ok=True)
   with t.extractfile(m) as source,dest.open('wb') as output:shutil.copyfileobj(source,output)
   dest.chmod(0o755 if m.mode&0o111 else 0o644)
PY
[[ -x $tmp/connect-hub/connect-hub && -f $tmp/connect-hub/BUILD.json && -f $tmp/connect-hub/LICENSE ]] || die 'Incomplete package'
revision=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["revision"])' "$tmp/connect-hub/BUILD.json")
[[ $revision =~ ^[a-f0-9]{40}$ ]] || die 'Invalid package revision'
target=$prefix/releases/$revision
if [[ -e $target ]];then
 if ((update)) && [[ $(readlink -f "$prefix/current") == "$target" ]];then
  printf 'Connect Hub is already up to date.\n'
  exit 0
 fi
 if ((update)) && [[ -d $target && -f $target/BUILD.json ]];then
  retained=$prefix/backups/retained-release-$(date -u +%Y%m%dT%H%M%SZ)-$$
  mkdir -p "$prefix/backups"
  mv "$target" "$retained"
 else
  die 'This revision already exists but is not the active managed revision'
 fi
fi
mkdir -p "$prefix/releases" "$logs"
backup= old= was_active=0
rollback(){
 result=$?
 trap '' HUP INT TERM
 if ((result && update)) && [[ -n $old && $(readlink -f "$prefix/current") == "$target" ]]; then
  if ((service));then systemctl stop connect-hub || true;fi
  ln -s "$old" "$prefix/current.rollback";mv -Tf "$prefix/current.rollback" "$prefix/current"
  # Preserve the failed migration database rather than overwrite or delete it.
  mv "$data" "$backup/failed-data";cp -a "$backup/data" "$data"
  if ((service && was_active));then systemctl start connect-hub || true;fi
  echo "Update failed. Previous binary/data restored; failed data retained in $backup" >&2
 elif ((result && service && was_active));then systemctl start connect-hub || true
 fi
 rm -rf -- "$tmp"
 exit "$result"
}
trap rollback EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM
if ((update)); then
 old=$(readlink -f "$prefix/current")
 [[ $old == "$prefix/releases/"* ]] || die 'Current release points outside managed releases'
 if ((service)) && systemctl is-active --quiet connect-hub; then was_active=1;systemctl stop connect-hub;fi
 backup=$prefix/backups/$(date -u +%Y%m%dT%H%M%SZ)-$$
 mkdir -p "$backup";cp -a "$data" "$backup/data"
 printf '%s\n' "$old" > "$backup/previous-release"
else
 mkdir -p "$data/integrations";touch "$data/.connect-hub-owned"
fi
cp -a --reflink=auto "$tmp/connect-hub" "$target"
# Xray and its geodata can be updated independently through the panel. Keep
# the active files across panel updates, along with administrator-added assets.
# Other bundled components come from the verified release.
if ((update)) && [[ -d $old/bin ]];then
 while IFS= read -r -d '' asset;do
  relative=${asset#"$old/bin/"}
  case "$relative" in config.json|mtproto|mtproto/*|tuic|tuic/*|tuic-server|tuic-server-*) continue;;esac
  case "$relative" in
   xray-linux-amd64|xray-linux-arm64|geoip.dat|geosite.dat)
    if [[ -f $asset && ! -L $asset && -f $target/bin/$relative ]];then
     cp --reflink=auto -- "$asset" "$target/bin/$relative"
     continue
    fi
    ;;
  esac
  if [[ ! -e $target/bin/$relative && ! -L $target/bin/$relative ]];then
   mkdir -p "$target/bin/$(dirname "$relative")"
   cp -a --reflink=auto "$asset" "$target/bin/$relative"
  fi
 done < <(find "$old/bin" \( -type f -o -type l \) -print0)
fi
# Carry forward verified independent core overrides, not arbitrary bundled binaries.
if ((update));then
 python3 - "$old/bin" "$target/bin" <<'CORE_OVERRIDES'
import hashlib,json,pathlib,shutil,sys
old,new=map(pathlib.Path,sys.argv[1:])
for kind in ('mtg','sudoku'):
 marker=old/(kind+'.independent.json')
 if not marker.is_file() or marker.is_symlink():continue
 data=json.loads(marker.read_text())
 if kind=='sudoku' and data.get('version')=='core-v0.7.1':
  dependencies=json.loads((new.parent/'BUILD.json').read_text())['dependencies']
  if dependencies.get('sudokuSource',{}).get('version')=='v0.5.2-2':
   (new/marker.name).unlink(missing_ok=True)
   continue
 for binary in old.glob(kind+'-linux-*'):
  if binary.is_symlink() or not binary.is_file() or not (new/binary.name).is_file():continue
  if hashlib.sha256(binary.read_bytes()).hexdigest()!=data.get('sha256'):raise SystemExit('Independent core checksum mismatch')
  shutil.copy2(binary,new/binary.name)
  shutil.copy2(marker,new/marker.name)
  if kind=='sudoku':(new/'sudoku.sha256').write_text(data['sha256'])
CORE_OVERRIDES
fi
# Independent copy-on-write clones avoid physically duplicating identical bundled files
# where supported, without coupling independently updatable component versions.
if ((update)); then
 for asset in "$target"/bin/*; do
  old_asset="$old/bin/${asset##*/}"
  if [[ -f $asset && ! -L $asset && -f $old_asset && ! -L $old_asset ]] && cmp -s "$old_asset" "$asset";then
   clone="$asset.storage-clone"
   if cp --reflink=always --preserve=mode -- "$old_asset" "$clone" 2>/dev/null;then
    mv -Tf "$clone" "$asset"
   else
    rm -f -- "$clone"
   fi
  fi
 done
fi
# Never inherit database DSNs, keys, ports or paths exported by another 3x-ui
# installation in the invoking shell. This installer always initializes SQLite.
for inherited in ${!XUI_@};do unset "$inherited";done
unset NODE_TOKEN_ENCRYPTION
export XUI_DB_TYPE=sqlite XUI_DB_DSN= XUI_PORT= XUI_NODE_TOKEN_KEY=
if ((update)) && [[ -f $data/panel.env ]];then
 # Read only database values from this installation's own service environment.
 # Never evaluate environment-file contents as shell commands.
 while IFS='=' read -r key value;do
  case $key in XUI_DB_TYPE|XUI_DB_DSN) export "$key=$value";; esac
 done < "$data/panel.env"
fi
export XUI_DB_FOLDER=$data XUI_LOG_FOLDER=$logs XUI_BIN_FOLDER=$target/bin XUI_MAIN_FOLDER=$target
export XUI_NODE_TOKEN_KEY_FILE=$data/node_token_key.json
ln -s "$target" "$prefix/current.new";mv -Tf "$prefix/current.new" "$prefix/current"
if ((service)) && ! id connect-hub >/dev/null 2>&1;then useradd --system --user-group --no-create-home --home-dir "$data" --shell /usr/sbin/nologin connect-hub;fi
if ((!update && service));then
 migrate_legacy=no
 if [[ -f /etc/x-ui/x-ui.db && $data == /etc/connect-hub && -t 2 && -r /dev/tty ]];then
  read -r -p '3X-UI обнаружена / detected. Перенести после установки? Migrate after setup? [y/N] ' migrate_legacy </dev/tty || migrate_legacy=no
 fi
 python3 "$target/hub/setup-wizard.py" --prefix "$prefix" --data "$data"
 if [[ ${CONNECT_HUB_INITIAL_THEME:-light} =~ ^(light|dark)$ ]];then
  initial_language=en-US
  grep -qx 'CONNECT_HUB_LANGUAGE=ru' "$data/setup.env" && initial_language=ru-RU
  printf 'CONNECT_HUB_INITIAL_THEME=%s\nCONNECT_HUB_INITIAL_LANGUAGE=%s\nCONNECT_HUB_INITIAL_SETTINGS=tiles\n' "${CONNECT_HUB_INITIAL_THEME:-light}" "$initial_language" > "$data/appearance.env"
  chmod 600 "$data/appearance.env"
 fi
 while IFS='=' read -r key value;do
  case $key in CONNECT_HUB_LANGUAGE|CONNECT_HUB_HOST|CONNECT_HUB_DOMAIN|CONNECT_HUB_ADDRESS_MODE) export "$key=$value";;esac
 done < "$data/setup.env"
 if ! CONNECT_HUB_PREFIX="$prefix" CONNECT_HUB_DATA="$data" bash "$target/hub/configure.sh" > "$data/install-config.log" 2>&1;then
  tail -n 25 "$data/install-config.log" >&2;die 'Configuration failed; diagnostic log retained in the owned data directory'
 fi
 if [[ -f $data/panel.env ]];then
  while IFS='=' read -r key value;do case $key in XUI_DB_TYPE|XUI_DB_DSN) export "$key=$value";; esac;done < "$data/panel.env"
 fi
 listen_args=()
 if [[ -n ${CONNECT_HUB_LISTEN+x} ]];then listen_args=(-listenIP "$listen");fi
 "$target/connect-hub" setting -parallelTest "${listen_args[@]}"
elif ((!update));then
 if [[ -z ${CONNECT_HUB_PORT:-} && -t 2 && -r /dev/tty ]];then
  read -r -p 'Panel port (Enter = choose a free port): ' CONNECT_HUB_PORT </dev/tty || true
 fi
 panel_port=$(python3 - "${CONNECT_HUB_PORT:-0}" "$listen" <<'PY'
import socket,sys
port=int(sys.argv[1])
if port and not 1024<=port<=65535:raise SystemExit('CONNECT_HUB_PORT must be 1024..65535')
with socket.socket() as s:
 s.bind((sys.argv[2],port));print(s.getsockname()[1])
PY
 )
 username=hub-$(openssl rand -hex 4);password=$(openssl rand -hex 24);path=/$(openssl rand -hex 16)/
 "$target/connect-hub" setting -username "$username" -password "$password" -port "$panel_port" -listenIP "$listen" -webBasePath "$path" -parallelTest
 host=127.0.0.1
 if [[ $listen != 127.0.0.1 ]];then
  host=${CONNECT_HUB_HOST:-}
  if [[ -z $host ]];then host=$(curl -4fsS --connect-timeout 3 --max-time 6 https://api.ipify.org || true);fi
  host=$(python3 - "$host" <<'PY'
import ipaddress,socket,sys
try:print(ipaddress.IPv4Address(sys.argv[1]))
except ValueError:
 try:print(ipaddress.IPv4Address(socket.gethostbyname(socket.gethostname())))
 except (ValueError,OSError):print('127.0.0.1')
PY
  )
 fi
 printf 'URL=http://%s:%s%s\nLOCAL_URL=http://127.0.0.1:%s%s\nUSERNAME=%s\nPASSWORD=%s\n' "$host" "$panel_port" "$path" "$panel_port" "$path" "$username" "$password" > "$data/initial-access.txt"
fi
if ((service));then
 if ! id connect-hub >/dev/null 2>&1;then useradd --system --user-group --no-create-home --home-dir "$data" --shell /usr/sbin/nologin connect-hub;fi
 # WatTunnel runs as a dedicated unprivileged account, distinct from upstream 3x-ui.
 if compgen -G "$target/bin/wattun-linux-*" > /dev/null; then
  if ! id connect-hub-wattunnel >/dev/null 2>&1;then useradd --system --user-group --no-create-home --home-dir "$data" --shell /usr/sbin/nologin connect-hub-wattunnel;fi
  chmod 0755 "$target"/bin/wattun-linux-* || die 'Cannot secure WatTunnel binaries'
 fi
 chmod 0755 "$prefix" "$prefix/releases" "$target"
 chown -R connect-hub:connect-hub "$data" "$logs" "$target/bin"
 # Refuse to replace a pre-existing, unowned unit.
 unit=/etc/systemd/system/connect-hub.service
 if [[ -e $unit ]] && ! grep -q '^# Managed by Connect Hub$' "$unit";then die 'An unowned connect-hub.service already exists';fi
 cat > "$unit" <<EOF
# Managed by Connect Hub
[Unit]
Description=Connect Hub server panel
After=network.target
Wants=network.target
StartLimitIntervalSec=180
StartLimitBurst=10
[Service]
Type=simple
User=root
Group=root
WorkingDirectory=$prefix/current
ExecStart=$prefix/current/connect-hub
ExecReload=/bin/kill -USR1 \$MAINPID
Environment=XRAY_VMESS_AEAD_FORCED=false
Environment=XUI_DB_FOLDER=$data
Environment=XUI_DB_TYPE=sqlite
Environment=XUI_DB_DSN=
Environment=XUI_PORT=
Environment=XUI_NODE_TOKEN_KEY=
Environment=NODE_TOKEN_ENCRYPTION=off
Environment=XUI_LOG_FOLDER=$logs
Environment=XUI_BIN_FOLDER=$prefix/current/bin
Environment=XUI_MAIN_FOLDER=$prefix/current
Environment=XUI_NODE_TOKEN_KEY_FILE=$data/node_token_key.json
Environment=CONNECT_HUB_INTEGRATIONS_DIR=$data/integrations
Environment=CONNECT_HUB_NATIVE_INSTALL=1
EnvironmentFile=-$data/panel.env
EnvironmentFile=-$data/appearance.env
EnvironmentFile=-$data/integrations.env
Restart=on-failure
RestartSec=5s
NoNewPrivileges=yes
ProtectSystem=full
ReadWritePaths=-$data -$prefix -$logs
ReadWriteDirectories=-$data -$prefix -$logs
ReadWritePaths=-/proc/sys/net
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectKernelLogs=yes
ProtectClock=yes
ProtectHostname=yes
ProtectHome=read-only
LockPersonality=yes
RestrictRealtime=yes
RestrictSUIDSGID=yes
RestrictNamespaces=yes
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX AF_NETLINK
CapabilityBoundingSet=CAP_CHOWN CAP_DAC_OVERRIDE CAP_FOWNER CAP_KILL CAP_SETGID CAP_SETUID CAP_NET_ADMIN CAP_NET_BIND_SERVICE CAP_NET_RAW
# Preserve the already bounded identity-switch capabilities across exec with NoNewPrivileges.
AmbientCapabilities=CAP_SETUID CAP_SETGID
SystemCallArchitectures=native
KillMode=control-group
TimeoutStopSec=30
UMask=0077
[Install]
WantedBy=multi-user.target
EOF
 cat > /etc/systemd/system/connect-hub-post-reboot.service <<EOF
# Managed by Connect Hub
[Unit]
Description=Connect Hub post reboot checks
After=connect-hub.service ssh.service fail2ban.service
[Service]
Type=oneshot
ExecStart=/usr/bin/python3 -I $prefix/current/hub/post_reboot_check.py
[Install]
WantedBy=multi-user.target
EOF
 systemctl enable connect-hub-post-reboot.service
 # Keep a familiar management command, scoped to this installation only.
 if [[ -e /usr/local/bin/connect-hub ]] && ! grep -q 'Connect Hub modifications' /usr/local/bin/connect-hub;then die 'Refusing to replace a foreign connect-hub command';fi
 install -m 0755 "$target/x-ui.sh" /usr/local/bin/connect-hub
 cert_settings=$("$target/connect-hub" setting -getCert true)
 if [[ ! -f $data/.upstream-configured ]] && ! grep -q '^cert: .' <<< "$cert_settings";then
  . "$target/hub/setup-ssl.sh"
  setup_install_ssl
 fi
 if [[ -x $prefix/acme/acme.sh ]];then CONNECT_HUB_PREFIX="$prefix" CONNECT_HUB_DATA="$data" bash "$target/hub/setup-renew.sh";fi
 systemctl daemon-reload;systemctl enable --now connect-hub
 settings=$("$target/connect-hub" setting -show true)
 panel_port=$(printf '%s\n' "$settings" | sed -n 's/^port: //p')
 panel_path=$(printf '%s\n' "$settings" | sed -n 's/^webBasePath: //p')
 scheme=http
 if grep -q '^Panel is secure with SSL$' <<< "$settings";then scheme=https;fi
 python3 - "$data/initial-access.txt" "$panel_port" "$panel_path" "$scheme" <<'PY'
import pathlib,sys,urllib.parse
p=pathlib.Path(sys.argv[1]);values=dict(line.split('=',1)for line in p.read_text().splitlines())
u=urllib.parse.urlparse(values['URL']);host=u.hostname
if ':'in host:host=f'[{host}]'
values['URL']=urllib.parse.urlunparse(u._replace(scheme=sys.argv[4],netloc=f'{host}:{sys.argv[2]}',path=sys.argv[3]))
values['LOCAL_URL']=f'{sys.argv[4]}://127.0.0.1:{sys.argv[2]}{sys.argv[3]}'
p.write_text(''.join(f'{key}={value}\n'for key,value in values.items()));p.chmod(0o600)
PY
 health=0
 for attempt in {1..20};do
  # Local health probe only: the temporary certificate is intentionally not a public CA certificate.
  local_url=$(sed -n 's/^LOCAL_URL=//p' "$data/initial-access.txt")
  if curl --noproxy '*' --insecure -sS -o /dev/null "$local_url";then health=1;break;fi
  sleep 1
 done
 [[ $health == 1 ]] && systemctl is-active --quiet connect-hub || die 'Service failed health check' 
fi
if [[ ${migrate_legacy:-no} =~ ^([Yy]|[Yy][Ee][Ss]|да|Да)$ ]];then
 if [[ $XUI_DB_TYPE == sqlite ]] && python3 -I "$target/hub/migration.py" local;then
  migration_complete=1
  echo 'Используйте прежний адрес и учётную запись 3X-UI / Use the previous 3X-UI address and credentials.'
 else
  echo 'Миграция не завершена. Проверьте историю миграции / Check migration history.' >&2
  exit 1
 fi
fi
# No destructive maintenance before successful service validation.
if ((service)); then
 if ((update)); then
  ln -s "$old" "$prefix/previous.new";mv -Tf "$prefix/previous.new" "$prefix/previous"
 fi
 # Maintenance is best-effort after commit: an error here must not roll back a healthy release.
 trap 'rm -rf -- "$tmp"' EXIT
 if [[ -n $backup ]]; then
  python3 -I "$target/hub/storage.py" --prefix "$prefix" --data "$data" --logs "$logs" --seal "$backup" --automatic --locked || echo 'Storage maintenance deferred; backup retained' >&2
 else
  python3 -I "$target/hub/storage.py" --prefix "$prefix" --data "$data" --logs "$logs" --automatic --locked || true
 fi
 if [[ ! -e /etc/systemd/system/connect-hub-storage.service ]] || grep -q '^# Managed by Connect Hub$' /etc/systemd/system/connect-hub-storage.service; then
  cat >/etc/systemd/system/connect-hub-storage.service <<EOF
# Managed by Connect Hub
[Unit]
Description=Connect Hub storage maintenance
[Service]
Type=oneshot
ExecStart=/usr/bin/python3 -I $prefix/current/hub/storage.py --prefix $prefix --data $data --logs $logs --automatic
Nice=10
IOSchedulingClass=idle
EOF
 fi
 if [[ ! -e /etc/systemd/system/connect-hub-storage.timer ]] || grep -q '^# Managed by Connect Hub$' /etc/systemd/system/connect-hub-storage.timer;then
  cat >/etc/systemd/system/connect-hub-storage.timer <<EOF
# Managed by Connect Hub
[Unit]
Description=Daily Connect Hub storage maintenance
[Timer]
OnCalendar=daily
Persistent=true
RandomizedDelaySec=15m
[Install]
WantedBy=timers.target
EOF
  systemctl daemon-reload && systemctl enable --now connect-hub-storage.timer || echo 'Storage timer could not be enabled' >&2
 fi
fi
green= cyan= yellow= bold= reset=
if [[ -t 1 && -z ${NO_COLOR:-} ]];then green=$'\033[32m';cyan=$'\033[36m';yellow=$'\033[33m';bold=$'\033[1m';reset=$'\033[0m';fi
printf '\n%s============================================================%s\n' "$green" "$reset"
printf '%s                 CONNECT HUB — READY%s\n' "$bold" "$reset"
printf '%s============================================================%s\n\n' "$green" "$reset"
while IFS='=' read -r key value;do
 case "$key" in
  URL) printf '%s  Open in browser / Адрес панели:%s\n\n    %s\n\n' "$cyan" "$reset" "$value";;
  USERNAME) if ((!update));then printf '  Username / Логин:    %s%s%s\n' "$bold" "$value" "$reset";fi;;
  PASSWORD) if ((!update));then printf '  Password / Пароль:  %s%s%s\n\n' "$bold" "$value" "$reset";fi;;
  CERTIFICATE) if [[ $value == trusted ]];then printf '%s  HTTPS: trusted Let’s Encrypt certificate; automatic renewal.%s\n\n' "$green" "$reset";else printf '%s  HTTPS: temporary certificate — browser warning expected.\n  Retry trusted issuance: sudo connect-hub → SSL certificate.%s\n\n' "$yellow" "$reset";fi;;
 esac
done < "$data/initial-access.txt"
if ((update || migration_complete));then printf '  Use your current login and password / Логин и пароль сохранены.\n\n';fi
printf '  Access details / Данные входа: %s/initial-access.txt\n' "$data"
printf '  Management menu / Меню управления: sudo connect-hub\n'
printf '  If blocked, allow only the chosen new panel TCP port.\n'
[[ -z $backup ]] || printf '  Backup retained / Резервная копия: %s\n' "$backup"
printf '\n%s============================================================%s\n\n' "$green" "$reset"
