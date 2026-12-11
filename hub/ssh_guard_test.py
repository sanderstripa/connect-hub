import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import ssh_guard as guard


class GuardTest(unittest.TestCase):
    def test_reject(self):
        for p in [dict(action='remove'), dict(action='ban',ip='::1;id'),
                  dict(action='start ssh'), dict(action='save', maxretry=True),
                  dict(action='trust',ip='fe80::1%eth0')]:
            with self.assertRaises(ValueError):
                guard.execute(p)

    def test_times(self):
        result = guard.bans('192.0.2.5 \t2026-01-01 00:00:00 + 60 = 2026-01-01 00:01:00\n'
                            '2001:db8::1 \t2026-01-01 00:00:00 + -1 = 9999-12-31 23:59:59')
        self.assertIsNone(result['2001:db8::1']['expiry'])
        self.assertGreater(result['192.0.2.5']['expiry'], 0)

    def test_restore(self):
        with tempfile.TemporaryDirectory() as d, patch.object(guard,'CONF',Path(d)/'guard.local'), \
             patch.object(guard,'live',return_value=True), patch.object(guard,'enabled',return_value=True), \
             patch.object(guard,'client',side_effect=['OK',RuntimeError('reload'),'OK']) as cmd:
            old = guard.HEADER+'maxretry = 7\n'
            guard.CONF.write_text(old)
            with self.assertRaises(RuntimeError):
                guard.apply(dict(maxretry=8))
            self.assertEqual(guard.CONF.read_text(),old)
            self.assertEqual(next(Path(d).glob('*.bak.*')).read_text(),old)
            self.assertEqual(cmd.call_count,3)
