import unittest
from types import SimpleNamespace
from system_updates import parse_plan, security_origin

class SystemUpdateTests(unittest.TestCase):
    def test_simulation_accepts_upgrade_and_new_dependency(self):
        self.assertEqual(parse_plan('Inst linux-image-amd64 [6.1] (6.2 Debian)\nInst linux-image-6.2 (6.2 Debian)\n'), ['linux-image-amd64', 'linux-image-6.2'])

    def test_removals_and_held_changes_refused(self):
        for plan in ['Remv openssh-server [1.0]', 'Purg fail2ban', 'The following held packages will be changed:']:
            with self.assertRaises(RuntimeError):
                parse_plan(plan)

    def test_security_origin_requires_trust_and_distribution(self):
        self.assertTrue(security_origin(SimpleNamespace(trusted=True, origin='Debian', archive='stable-security', label='Debian-Security')))
        self.assertFalse(security_origin(SimpleNamespace(trusted=False, origin='Ubuntu', archive='noble-security', label='Ubuntu')))
        self.assertFalse(security_origin(SimpleNamespace(trusted=True, origin='ThirdParty', archive='noble-security', label='Other')))
