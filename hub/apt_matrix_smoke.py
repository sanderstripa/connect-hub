#!/usr/bin/env python3
"""Read-only APT planning smoke for the disposable CI distributions."""
import pathlib
import tempfile
import system_updates

with tempfile.TemporaryDirectory() as temp:
    system_updates.LOG = pathlib.Path(temp) / 'apt.log'
    packages = system_updates.packages()
    assert all(p['installed'] and p['available'] and system_updates.PACKAGE.fullmatch(p['name']) for p in packages)
    print(f'APT simulation returned {len(packages)} eligible packages')
