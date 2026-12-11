"""Disposable hosted runner only. Never run on a production host."""
import os
from pathlib import Path
import ssh_guard as g

if os.environ.get('GITHUB_ACTIONS') != 'true' or os.environ.get('RUNNER_ENVIRONMENT') != 'github-hosted':
    raise SystemExit('Requires isolated hosted runner')
if Path('/etc/fail2ban').exists() or Path(g.CLIENT).exists():
    raise SystemExit('Expected clean VM')


def call(action, **args):
    return g.main(dict(action=action, **args))


s = call('install')
assert s['ssh'] and s['auto'] and (s['maxretry'],s['findtime'],s['bantime']) == (5,1800,2592000)
before = g.CONF.read_bytes()
call('install')
assert g.CONF.read_bytes() == before
assert call('save',maxretry=6,findtime=60,bantime=3600,increment=True)['increment']
assert call('restart')['maxretry'] == 6
for ip in ('192.0.2.19','2001:db8::19'):
    assert ip in call('ban',ip=ip,confirm=True)['bans']
    assert ip not in call('unban',ip=ip)['bans']
    assert ip in call('trust',ip=ip)['trusted']
    assert ip not in call('untrust',ip=ip)['trusted']
assert not call('unprotect')['ssh']
assert call('protect')['ssh']
assert not call('disable')['auto']
assert call('enable')['auto']
assert not call('stop')['active']
assert call('start')['ssh']
assert not call('remove',confirm=True)['installed']
