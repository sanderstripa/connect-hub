#!/usr/bin/env python3
"""Record connectivity-related service checks after an explicitly requested reboot."""
import json
import pathlib
import subprocess
import time
import sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import system_updates
import core_updates

path = system_updates.STATE
if path.exists():
    state = json.loads(path.read_text())
    if state.get('state') == 'rebooting':
        failures = []
        checks = {}
        for name in ('connect-hub', 'ssh', 'fail2ban'):
            # Fail2ban is optional. Verify it if installed.
            exists = subprocess.run(['/usr/bin/systemctl', 'show', '-p', 'LoadState', '--value', name], capture_output=True, text=True).stdout.strip()
            if name == 'fail2ban' and exists == 'not-found':
                continue
            status = subprocess.run(['/usr/bin/systemctl', 'is-active', '--quiet', name]).returncode == 0
            checks[name] = status
            if not status:
                failures.append(name)
        try:
            core_updates.health()
            for kind, expected in state.get('listeners', {}).items():
                if kind in ('xray', 'sudoku', 'mtg'):
                    core_updates.verify_listeners(kind, set(expected))
            checks['networkComponents'] = True
        except Exception:
            checks['networkComponents'] = False
            failures.append('network components')
        state['checks'] = checks
        state['state'] = 'failed' if failures else 'success'
        if failures:
            state['error'] = 'Services requiring attention: ' + ', '.join(failures)
        state['finishedAt'] = int(time.time())
        system_updates.publish(state)
