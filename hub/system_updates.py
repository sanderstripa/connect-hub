#!/usr/bin/env python3
"""Fixed native Connect Hub system update worker. Never accepts shell commands."""
import fcntl
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import time

PREFIX = pathlib.Path('/opt/connect-hub')
STATE = PREFIX / 'system-update-state.json'
LOG = PREFIX / 'system-update.log'
ACTIONS = {'check', 'security', 'all', 'fail2ban', 'reboot'}
APT = ['/usr/bin/apt-get', '-o', 'DPkg::Lock::Timeout=60',
       '-o', 'Dpkg::Options::=--force-confold', '--no-remove']
ENV = {'PATH': '/usr/sbin:/usr/bin:/sbin:/bin', 'LC_ALL': 'C',
       'DEBIAN_FRONTEND': 'noninteractive', 'NEEDRESTART_MODE': 'l'}
PACKAGE = re.compile(r'^[a-z0-9][a-z0-9+.-]*(?::[a-z0-9-]+)?$')


def run(args, *, timeout=1800):
    result = subprocess.run(args, env=ENV, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                            text=True, timeout=timeout, check=False)
    if LOG.exists() and LOG.stat().st_size > 8 * 1024 * 1024:
        LOG.replace(LOG.with_suffix('.previous.log'))
    with LOG.open('a') as out:
        out.write(result.stdout)
    if result.returncode:
        raise RuntimeError(f'{args[0]} exited {result.returncode}: {result.stdout[-2000:]}')
    return result.stdout


def security_origin(origin):
    return origin.trusted and origin.origin in ('Debian', 'Ubuntu') and (
        origin.archive.endswith('-security') or origin.label == 'Debian-Security')


def packages():
    import apt
    cache = apt.Cache()
    planned = set(parse_plan(run(APT + ['-s', 'upgrade', '--with-new-pkgs'], timeout=120)))
    held = set(run(['/usr/bin/apt-mark', 'showhold'], timeout=30).splitlines())
    result = []
    for pkg in cache:
        if not pkg.is_installed or not pkg.is_upgradable or not pkg.candidate:
            continue
        if (pkg.name not in planned and pkg.fullname not in planned) or pkg.name in held or pkg.fullname in held:
            continue
        candidate = pkg.candidate
        if not any(o.trusted for o in candidate.origins):
            continue
        result.append({'name': pkg.fullname, 'installed': pkg.installed.version,
                       'available': candidate.version,
                       'security': any(security_origin(o) for o in candidate.origins)})
    return result


def parse_plan(output):
    if any(line.startswith(('Remv ', 'Purg ')) for line in output.splitlines()):
        raise RuntimeError('APT simulation would remove packages')
    if 'The following held packages will be changed:' in output:
        raise RuntimeError('APT simulation would change held packages')
    return [line.split()[1] for line in output.splitlines() if line.startswith('Inst ')]


def reboot_required():
    if pathlib.Path('/run/reboot-required').exists():
        return True
    running = os.uname().release
    for image in pathlib.Path('/boot').glob('vmlinuz-*'):
        version = image.name.removeprefix('vmlinuz-')
        if subprocess.run(['/usr/bin/dpkg', '--compare-versions', version, 'gt', running], env=ENV, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=5).returncode == 0:
            return True
    return False


def publish(state):
    tmp = STATE.with_suffix('.tmp')
    tmp.write_text(json.dumps(state))
    os.chmod(tmp, 0o600)
    tmp.replace(STATE)
    if state.get('state') in ('success', 'failed'):
        history = PREFIX / 'system-update-history.jsonl'
        if history.exists() and history.stat().st_size > 1024 * 1024:
            history.replace(history.with_suffix('.previous.jsonl'))
        with os.fdopen(os.open(history, os.O_WRONLY | os.O_APPEND | os.O_CREAT, 0o600), 'a') as journal:
            journal.write(json.dumps(state) + '\n')



def main(action):
    if action not in ACTIONS or os.geteuid() != 0:
        raise RuntimeError('Unsupported action')
    if not pathlib.Path('/etc/connect-hub/.connect-hub-owned').is_file():
        raise RuntimeError('Managed installation required')
    distro = dict(line.split('=', 1) for line in pathlib.Path('/etc/os-release').read_text().splitlines() if '=' in line)
    if distro.get('ID', '').strip('"') not in ('debian', 'ubuntu'):
        raise RuntimeError('Unsupported operating system')
    with (PREFIX / 'storage.lock').open('a') as lock:
        state = {'action': action, 'state': 'running', 'startedAt': int(time.time()), 'packages': []}
        publish(state)
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            if action == 'reboot':
                if not reboot_required():
                    raise RuntimeError('No reboot requirement detected')
                import sys
                sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
                import core_updates
                state['listeners'] = {kind: sorted(core_updates.listeners(kind)) for kind in ('xray','sudoku','mtg')}
                state.update(state='rebooting', finishedAt=int(time.time()))
                publish(state)
                run(['/usr/bin/systemctl', 'reboot'])
                return
            if shutil.disk_usage('/').free < 256 * 1024 * 1024:
                raise RuntimeError('Insufficient disk space')
            try:
                import apt  # noqa: F401
            except ImportError as exc:
                raise RuntimeError('python3-apt is required for trusted security update classification') from exc
            run(APT + ['-o', 'APT::Update::Error-Mode=any', 'update'], timeout=600)
            available = packages()
            state['packages'] = available
            if action != 'check':
                if run(['/usr/bin/dpkg', '--audit'], timeout=30).strip():
                    raise RuntimeError('Package manager requires recovery; inspect dpkg --audit')
                if action == 'all':
                    args = ['upgrade', '--with-new-pkgs']
                else:
                    selected = [p for p in available if (p['security'] if action == 'security' else p['name'].split(':')[0] == 'fail2ban')]
                    if not selected:
                        raise RuntimeError('No matching updates available')
                    if not all(PACKAGE.fullmatch(p['name']) for p in selected):
                        raise RuntimeError('Invalid APT package identifier')
                    args = ['install', '--only-upgrade'] + [p['name'] + '=' + p['available'] for p in selected]
                plan = run(APT + ['-s'] + args, timeout=120)
                planned = parse_plan(plan)
                if action != 'all':
                    allowed = {p['name'].split(':')[0] for p in selected}
                    if any(p.split(':')[0] not in allowed for p in planned):
                        raise RuntimeError('APT requires additional package changes; use the reviewed full system update instead')
                if planned:
                    # A download-only pass verifies downloads and APT's space requirements before installation.
                    run(APT + ['-y', '--download-only'] + args)
                    run(APT + ['-y'] + args)
                if action == 'fail2ban' or any(p.split(':')[0] == 'fail2ban' for p in planned):
                    run(['/usr/bin/fail2ban-client', '-t'], timeout=60)
                    run(['/usr/bin/systemctl', 'is-active', 'fail2ban'], timeout=20)
                    run(['/usr/bin/fail2ban-client', 'status', 'sshd'], timeout=20)
                state['packages'] = packages()
            state.update(state='success', finishedAt=int(time.time()))
        except Exception as exc:
            state.update(state='failed', error=str(exc)[-2000:], finishedAt=int(time.time()))
        publish(state)
        if state['state'] == 'failed':
            return 1
    return 0


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit('Expected one fixed action')
    sys.exit(main(sys.argv[1]))
