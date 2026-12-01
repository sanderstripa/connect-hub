#!/usr/bin/env python3
"""Final stable three-way reconciliation. Never overwrite conflicting local edits.

All output is disposable until reviewed. Source conflicts are retained verbatim
and reported together; this pass does not repeatedly apply historical patches.
"""
import collections
import json
import os
from pathlib import Path
import subprocess
import tempfile

OLD = "refs/tags/audit-upstream-v3.11.0"
NEW = "refs/tags/audit-upstream-v3.12.0"
BASE = "18bf000f8886c0b8f8c0df67d28a624e45ca3213"
OUT = Path(os.environ["RUNNER_TEMP"]) / "final-source-reconciliation"
OUT.mkdir(parents=True, exist_ok=True)

def git(*args, data=None, check=True):
    return subprocess.run(["git", *args], input=data, capture_output=True, check=check)

def tree(ref):
    result = {}
    for entry in git("ls-tree", "-r", "-z", ref).stdout.split(b"\0"):
        if not entry:
            continue
        meta, name = entry.split(b"\t", 1)
        mode, kind, sha = meta.decode().split()
        result[name.decode("utf-8", "surrogateescape")] = (mode, kind, sha)
    return result

def eligible(p):
    # A previous explicit user decision: filters scroll with the connections list.
    if p == "frontend/src/pages/clients/ClientsPage.css":
        return False
    if p.startswith(("internal/config/", "internal/hub/", "internal/sudoku/")):
        return False
    return p.startswith(("internal/", "frontend/src/", "tools/openapigen/")) or p in (
        "docs/public/openapi.json", "frontend/public/openapi.json"
    )

def blob(entry):
    return git("cat-file", "blob", entry[2]).stdout

def put(p, entry, content):
    path = Path(p)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content)
    path.chmod(0o755 if entry[0] == "100755" else 0o644)
    git("add", "--", p)

assert git("rev-parse","HEAD").stdout.decode().strip() == BASE
assert not git("status","--porcelain").stdout
old, new, hub = tree(OLD), tree(NEW), tree(BASE)
paths = sorted(p for p in set(old)|set(new) if old.get(p)!=new.get(p))
records = []
for p in paths:
    a, b, c = old.get(p), new.get(p), hub.get(p)
    info = {"path":p, "old":a, "stable":b, "hub":c}
    if b == c:
        status = "STABLE_EQUAL"
    elif not eligible(p):
        status = "PROTECTED_DIFFERENCE"
    elif c == a and b is None:
        git("rm", "--", p)
        status = "EXACT_BASE_DELETE"
    elif c == a and b and b[:2] in (("100644","blob"),("100755","blob")):
        put(p,b,blob(b))
        status = "EXACT_BASE_ADVANCE"
    elif not a or not b or not c or any(x[0] not in ("100644","100755") or x[1]!="blob" for x in (a,b,c)):
        status = "STRUCTURAL_CONFLICT"
    else:
        ab, bb, cb = blob(a), blob(b), blob(c)
        if b"\x00" in ab+bb+cb:
            status = "BINARY_CONFLICT"
        else:
            with tempfile.TemporaryDirectory() as d:
                f = [Path(d)/n for n in ("hub","base","stable")]
                for path, content in zip(f,(cb,ab,bb)):
                    path.write_bytes(content)
                m=git("merge-file","-p","--diff3",*map(str,f),check=False)
            if m.returncode == 0:
                if m.stdout == cb:
                    status = "CLEAN_ALREADY_CONTAINS"
                else:
                    put(p,c,m.stdout)
                    status = "CLEAN_THREE_WAY_ADVANCE"
            else:
                status = "OVERLAPPING_EDIT"
    info["result"]=status
    records.append(info)
    print(f"{status} {p}",flush=True)

# The old regression harness and the upstream runtime snapshot test declare
# some of the same helper names. Never add duplicate declarations. Keep the
# known-green local harness and leave the overlapping upstream test for review.
snapshot="internal/web/service/runtime_inbound_snapshot_test.go"
helpers="internal/web/service/oversized_inbound_runtime_helpers_test.go"
if Path(snapshot).exists() and Path(helpers).exists() and snapshot not in hub:
    git("rm","-f","--",snapshot)
    for r in records:
        if r["path"]==snapshot:
            r["result"]="OVERLAPPING_TEST_HELPERS"

git("diff","--cached","--check")
counts=collections.Counter(r["result"] for r in records)
(OUT/"paths.json").write_text(json.dumps(records,indent=2,ensure_ascii=True)+"\n")
# Map the final-state file evidence onto the original numbered 296 rows.
register=json.loads(Path("docs/1.1.2-upstream-batch-register.json").read_text())
by_path={r["path"]:r["result"] for r in records}
assert len(register)==296
for r in register:
    parents=git("rev-list","--parents","-n","1",r["sha"]).stdout.decode().split()[1:]
    touched=[p.decode("utf-8","surrogateescape") for p in git("diff","--name-only","--no-renames","-z",parents[0],r["sha"]).stdout.split(b"\0") if p]
    r["final_source_evidence"]=[{"path":p,"status":by_path.get(p,"NOT_CHANGED_IN_FINAL_RELEASE")} for p in touched]
(OUT/"numbered-register.json").write_text(json.dumps(register,indent=2,ensure_ascii=True)+"\n")
(OUT/"candidate.patch").write_bytes(git("diff","--cached","--binary","--full-index").stdout)
with open(os.environ["GITHUB_STEP_SUMMARY"],"a") as f:
    f.write("# Final stable source reconciliation\n\n")
    f.write(f"Compared {len(paths)} changed release paths against the current Connect Hub revision. No overlapping local edits were overwritten. All candidate changes are isolated.\n\n")
    for s,n in sorted(counts.items()):
        f.write(f"- {s}: {n}\n")
    f.write("\nThe numbered register includes path-level evidence for all 296 changes. No change is considered fully accepted solely from file equality. Conflicting paths are not silently discarded or counted as implemented.\n")
