"""Native Debian/Ubuntu SSH jail management. Input is JSON, never shell text."""
import fcntl
import ipaddress
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time

CLIENT = '/usr/bin/fail2ban-client'
CONF = Path('/etc/fail2ban/jail.d/zz-connect-hub-sshd.local')
HEADER = '# Managed by Connect Hub\n[sshd]\n'
UNIT = 'fail2ban.service'


def run(*args, check=True):
    p = subprocess.run(args, capture_output=True, text=True, timeout=300 if args[0] == 'apt-get' else 20,
                       env=dict(os.environ, LC_ALL='C', DEBIAN_FRONTEND='noninteractive',
                                NEEDRESTART_MODE='l', PATH='/usr/sbin:/usr/bin:/sbin:/bin'))
    if check and p.returncode:
        raise RuntimeError(' '.join(args[:3]) + ': ' + (p.stderr or p.stdout)[-320:])
    return p.stdout.strip()


def client(*args):
    return run(CLIENT, *args)


def service(action):
    return run('systemctl', action, UNIT, check=action not in ('is-active', 'is-enabled'))


def live():
    return service('is-active') == 'active'


def enabled():
    # systemd reports active before the control socket accepts requests.
    for attempt in range(30):
        try:
            listing = client('status')
            break
        except RuntimeError:
            if attempt == 29:
                raise
            time.sleep(0.2)
    for line in listing.splitlines():
        if 'Jail list:' in line:
            return 'sshd' in [j.strip() for j in line.split('Jail list:')[1].split(',')]
    raise ValueError('Cannot read jail list')


def bans(output):
    result = {}
    for line in output.splitlines():
        m = re.fullmatch(r'(\S+)\s+(.+?) \+ (-?\d+) = (.+)', line)
        if not m:
            raise ValueError('Unsupported Fail2ban ban list')
        ip, start, duration, end = m.groups()
        expiry = None if duration == '-1' else int(time.mktime(time.strptime(end, '%Y-%m-%d %H:%M:%S')))
        result[ip] = dict(start=start, end=None if expiry is None else end, expiry=expiry)
    return result


def status():
    if not Path(CLIENT).exists():
        return dict(installed=False)
    active = live()
    ssh = active and enabled()
    state = dict(now=int(time.time()), installed=True, version=client('-V'), active=active, ssh=ssh,
                 auto=service('is-enabled') == 'enabled', trusted=[], bans={})
    if ssh:
        def get(key, *extra):
            return client('get', 'sshd', key, *extra)
        state.update(maxretry=int(get('maxretry')), findtime=int(get('findtime')),
                     bantime=int(get('bantime')), increment=get('bantime.increment').lower() in ('true','1','yes'),
                     trusted=re.findall(r'^[|`]- (.+)$', get('ignoreip'), re.M),
                     bans=bans(get('banip', '--with-time')))
    return state


def write(path, text):
    with tempfile.NamedTemporaryFile(mode='w', dir=path.parent, delete=False) as f:
        f.write(text)
        f.flush()
        os.fsync(f.fileno())
    os.replace(f.name, path)


def apply(changes):
    if CONF.is_symlink():
        raise ValueError('Unsafe configuration path')
    old = CONF.read_text() if CONF.exists() else None
    if old is not None and not old.startswith(HEADER):
        raise ValueError('Existing unmanaged configuration')
    values = dict(line.split(' = ', 1) for line in (old or HEADER)[len(HEADER):].splitlines())
    values.update(changes)
    before = live()
    was = before and enabled()
    if old is not None:
        write(CONF.with_suffix('.bak.' + str(time.time_ns())), old)
    write(CONF, HEADER + ''.join(f'{k} = {v}\n' for k,v in values.items()))
    touched = False
    try:
        client('-t')
        if before:
            touched = True
            if changes.get('enabled') == 'false':
                if was:
                    client('stop', 'sshd')
            else:
                client('reload', '--if-exists', 'sshd')
            if enabled() != (values.get('enabled','true') == 'true'):
                raise RuntimeError('SSH jail state mismatch')
            for key in ('maxretry','findtime','bantime','bantime.increment'):
                if key in changes and client('get','sshd',key).lower() != str(changes[key]).lower():
                    raise RuntimeError('SSH setting mismatch: ' + key)
            if 'ignoreip' in changes:
                actual = set(re.findall(r'^[|`]- (.+)$', client('get','sshd','ignoreip'), re.M))
                if actual != set(changes['ignoreip'].split()):
                    raise RuntimeError('Trusted IP list mismatch')
    except Exception:
        if old is None:
            CONF.unlink()
        else:
            write(CONF, old)
        if touched:
            if was:
                client('reload', '--if-exists', 'sshd')
            elif enabled():
                client('stop','sshd')
        raise


def install():
    if shutil.which('fail2ban-client'):
        return
    previous = Path('/etc/fail2ban').exists()
    run('apt-get','install','-y','--no-remove','--no-upgrade','fail2ban','python3-systemd')
    if previous:
        return
    ports = sorted(set(re.findall(r'^port (\d+)$', run('/usr/sbin/sshd','-T'), re.M)))
    if not ports:
        raise ValueError('SSH ports unavailable')
    apply(dict(enabled='true', backend='systemd', port=','.join(ports),
               maxretry=5, findtime=1800, bantime=2592000, **{'bantime.increment':'true'}))
    service('enable')
    service('start')


def execute(p):
    action = p['action']
    if action == 'install':
        install()
    elif action == 'remove':
        if p.get('confirm') is not True:
            raise ValueError('Confirmation required')
        plan = run('apt-get','-s','remove','fail2ban')
        if re.findall(r'^Remv (\S+)',plan,re.M) != ['fail2ban']:
            raise ValueError('Unsafe package removal')
        run('apt-get','remove','-y','fail2ban')
    elif action in ('start','stop','restart','enable','disable'):
        if action in ('start','restart'):
            client('-t')
        service(action)
    elif action in ('protect','unprotect'):
        apply(dict(enabled='true' if action == 'protect' else 'false'))
    elif action == 'save':
        for key in ('maxretry','findtime','bantime'):
            n = p[key]
            if type(n) is not int or not (1 <= n <= 2147483647 or key == 'bantime' and n == -1):
                raise ValueError(key)
        if type(p['increment']) is not bool or not live() or not enabled():
            raise ValueError('Check SSH protection')
        apply({'maxretry':p['maxretry'], 'findtime':p['findtime'], 'bantime':p['bantime'],
               'bantime.increment':str(p['increment']).lower()})
    elif action in ('ban','unban','trust','untrust'):
        if '%' in p['ip']:
            raise ValueError('Invalid IP')
        ip = str(ipaddress.ip_address(p['ip']))
        state = status()
        if not state.get('ssh'):
            raise ValueError('SSH protection inactive')
        if action in ('trust','untrust'):
            trusted = set(state['trusted'])
            if action == 'trust':
                trusted.add(ip)
            else:
                trusted.discard(ip)
            if any(not re.fullmatch(r'[a-zA-Z0-9.:/_-]+', v) for v in trusted):
                raise ValueError('Unsupported ignoreip')
            apply(dict(ignoreip=' '.join(sorted(trusted))))
        else:
            if action == 'ban':
                if p.get('confirm') is not True or any(ipaddress.ip_address(ip) in ipaddress.ip_network(v,strict=False) for v in state['trusted']):
                    raise ValueError('Check confirmation and trusted addresses')
            client('set','sshd',action+'ip',ip)
    elif action != 'status':
        raise ValueError('Unknown action')
    return status()


def main(p):
    with open('/run/connect-hub-sshd.lock','a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        return execute(p)


if __name__ == '__main__':
    try:
        print(json.dumps(main(json.load(sys.stdin))))
    except Exception as e:
        print(json.dumps({'error':str(e)}))
