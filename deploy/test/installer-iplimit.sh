#!/usr/bin/env bash
# Exercise installer decisions. Real package checks run only in disposable containers.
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
if [[ ${1:-} == --real-packages ]]; then
    [[ -f /.dockerenv && ${GITHUB_ACTIONS:-} == true && ${RUNNER_ENVIRONMENT:-} == github-hosted ]]
    . /etc/os-release
    release=$ID
    [[ "$release" == debian || "$release" == ubuntu ]]
    if iplimit_ban_tools_present; then
        LOGE "The base image already has both tools."
        exit 1
    fi
    fail2ban-client() { return 1; }
    setup_fail2ban_iplimit() { ensure_iplimit_ban_tools; }
    setup_fail2ban_for_lifecycle install
    grep -Fxq 'XUI_ENABLE_FAIL2BAN=false' "$test_dir/iplimit.env"
    if iplimit_ban_tools_present; then
        LOGE "A fresh opt-out unexpectedly installed the tools."
        exit 1
    fi
    CONNECT_HUB_IP_LIMIT=true setup_fail2ban_for_lifecycle install
    setup_fail2ban_for_lifecycle update
    grep -Fxq 'XUI_ENABLE_FAIL2BAN=true' "$test_dir/iplimit.env"
    iptables --version
    ip6tables --version
    exit
fi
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
command() {
    if [[ "$*" == '-v iptables' || "$*" == '-v ip6tables' ]]; then
        [[ -f "$test_dir/tools" ]]
    else
        builtin command "$@"
    fi
}
install_tools() {
    printf '%s\n' "$*" >> "$test_dir/install"
    touch "$test_dir/tools"
}
apt-get() {
    if [[ "$*" == update ]]; then
        printf '%s\n' 'apt-get update' >> "$test_dir/install"
    else
        install_tools "apt-get $*"
    fi
}
dnf() { install_tools "dnf $*"; }
yum() { install_tools "yum $*"; }
pacman() { install_tools "pacman $*"; }
apk() { install_tools "apk $*"; }
check_packages() {
    local release="$1" VERSION_ID="$2" expected="$3"
    rm -f -- "$test_dir/tools" "$test_dir/install"
    ensure_iplimit_ban_tools
    ensure_iplimit_ban_tools
    [[ "$(cat "$test_dir/install")" == "$expected" ]]
}
for distro in ubuntu debian armbian; do
    check_packages "$distro" '' $'apt-get update\napt-get install -y iptables'
done
for distro in fedora amzn virtuozzo rhel almalinux rocky ol; do
    check_packages "$distro" '' 'dnf -y install iptables'
done
check_packages centos 7 'yum -y install iptables'
check_packages centos 9 'dnf -y install iptables'
for distro in arch manjaro parch; do
    check_packages "$distro" '' 'pacman -Sy --noconfirm iptables'
done
check_packages alpine '' 'apk add iptables'
printf 'PASS: fresh and legacy defaults, persisted consent, opt-out, invalid input and missing iptables tools\n'
