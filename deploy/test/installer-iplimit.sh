#!/usr/bin/env bash
# Exercise installer decisions without changing packages, services, or firewall rules.
set -euo pipefail
repo_root=$(cd "$(dirname "$0")/../.." && pwd)
sourcefile="$repo_root/x-ui.sh"
for fn in iplimit_preference_file persist_iplimit_preference setup_fail2ban_for_lifecycle iplimit_ban_tools_present ensure_iplimit_ban_tools; do
    eval "$(awk -v fn="$fn" '$0 == fn " () {" || $0 == fn "() {"{found=1} found{print} found && /^}$/{exit}' "$sourcefile")"
done
test_dir=$(mktemp -d)
trap 'rm -rf "$test_dir"' EXIT
export XUI_DB_FOLDER=$test_dir
unset CONNECT_HUB_IP_LIMIT XUI_ENABLE_FAIL2BAN
LOGE() { printf '%s\n' "$*"; }
setup_fail2ban_iplimit() { printf 'configured\n' >> "$test_dir/setup"; }
fail2ban-client() { return 1; }
setup_fail2ban_for_lifecycle update
[[ ! -e "$test_dir/iplimit.env" && ! -e "$test_dir/setup" ]]
setup_fail2ban_for_lifecycle install
grep -Fxq 'XUI_ENABLE_FAIL2BAN=false' "$test_dir/iplimit.env"
[[ ! -e "$test_dir/setup" ]]
CONNECT_HUB_IP_LIMIT=true setup_fail2ban_for_lifecycle install
setup_fail2ban_for_lifecycle update
grep -Fxq 'XUI_ENABLE_FAIL2BAN=true' "$test_dir/iplimit.env"
[[ $(wc -l < "$test_dir/setup") == 2 ]]
CONNECT_HUB_IP_LIMIT=false setup_fail2ban_for_lifecycle update
setup_fail2ban_for_lifecycle update
grep -Fxq 'XUI_ENABLE_FAIL2BAN=false' "$test_dir/iplimit.env"
[[ $(wc -l < "$test_dir/setup") == 2 ]]
if CONNECT_HUB_IP_LIMIT=invalid setup_fail2ban_for_lifecycle update; then exit 1; fi
grep -Fxq 'XUI_ENABLE_FAIL2BAN=false' "$test_dir/iplimit.env"
release=debian
command() {
    if [[ "$*" == '-v iptables' || "$*" == '-v ip6tables' ]]; then
        [[ -f "$test_dir/tools" ]]
    else
        builtin command "$@"
    fi
}
apt-get() {
    printf '%s\n' "$*" >> "$test_dir/install"
    if [[ "$*" == 'install -y iptables' ]]; then touch "$test_dir/tools"; fi
    return 0
}
ensure_iplimit_ban_tools
ensure_iplimit_ban_tools
[[ "$(cat "$test_dir/install")" == $'update\ninstall -y iptables' ]]
printf 'PASS: fresh and legacy defaults, persisted consent, opt-out, invalid input and missing iptables tools\n'
