#!/usr/bin/env python3
"""Read-only APT planning smoke for the disposable CI distributions."""
import json
import os
import pathlib
import subprocess
import tempfile
import system_updates

with tempfile.TemporaryDirectory() as temp:
    system_updates.LOG = pathlib.Path(temp) / 'apt.log'
    packages = system_updates.packages()
    assert all(p['installed'] and p['available'] and system_updates.PACKAGE.fullmatch(p['name']) for p in packages)
    print(f'APT simulation returned {len(packages)} eligible packages')

# Run the real worker only inside the explicitly marked, disposable CI container.
if os.getenv("CONNECT_HUB_DISPOSABLE_APT_TEST") == "1":
    assert os.geteuid() == 0 and pathlib.Path("/.dockerenv").exists()
    prefix = pathlib.Path("/opt/connect-hub")
    data = pathlib.Path("/etc/connect-hub")
    assert not prefix.exists() and not data.exists()
    prefix.mkdir()
    data.mkdir()
    (data / ".connect-hub-owned").touch()
    system_updates.LOG = prefix / "system-update.log"
    def installed():
        output = subprocess.check_output(["dpkg-query", "-W", "-f=${db:Status-Status} ${binary:Package}\n"], text=True)
        return {line.split()[1] for line in output.splitlines() if line.startswith("installed ")}
    before = installed()
    assert system_updates.main("check") == 0
    plan = json.loads(system_updates.STATE.read_text())
    assert plan["state"] == "success"
    if any(p["security"] for p in plan["packages"]):
        result = system_updates.main("security")
        outcome = json.loads(system_updates.STATE.read_text())
        # Dependencies outside the security-only plan are intentionally refused.
        assert result == 0 or "additional package changes" in outcome.get("error", "")
    assert system_updates.main("all") == 0
    assert before <= installed(), "APT worker unexpectedly removed installed packages"
    assert json.loads(system_updates.STATE.read_text())["state"] == "success"
    print("PASS: checked and applied eligible distribution packages using the real worker in a disposable container")
