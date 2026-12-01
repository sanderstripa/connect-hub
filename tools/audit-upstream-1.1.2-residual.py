#!/usr/bin/env python3
"""Compare unresolved release changes path by path; only trial in this checkout."""
import collections
import json
import os
from pathlib import Path
import subprocess

BASE = "f844de472c433a1f9bb0aa1f105a7c36119dc42a"
UPSTREAM = "refs/tags/audit-upstream-v3.12.0"
out = Path(os.environ["RUNNER_TEMP"]) / "path-review"
out.mkdir(parents=True, exist_ok=True)

def git(*args, data=None, check=True):
    return subprocess.run(["git", *args], input=data, capture_output=True, check=check)

def tree(ref):
    result = {}
    for entry in git("ls-tree", "-r", "-z", ref).stdout.split(b"\0"):
        if entry:
            meta, name = entry.split(b"\t", 1)
            result[name.decode("utf-8", "surrogateescape")] = meta
    return result

def allowed(path):
    if path.startswith("internal/config/version"):
        return False
    return path.startswith(("internal/", "frontend/src/", "tools/openapigen/")) or path in (
        "frontend/public/openapi.json", "docs/public/openapi.json"
    )

assert git("rev-parse", "HEAD").stdout.decode().strip() == BASE
assert not git("status", "--porcelain").stdout
rows = json.loads(Path("docs/1.1.2-upstream-batch-register.json").read_text())
assert len(rows) == 296
todo = [r for r in rows if not r.get("review_status") and r.get("second_status") in
        ("THREE_WAY_CONFLICT", "PROTECTED_REVIEW", "MERGE_REVIEW")]
assert len(todo) == 169
original = tree(BASE)
stable = tree(UPSTREAM)
# Previously adapted changes cannot be automatically re-imported based on a context mismatch.
# Record their file evidence, but leave any residual semantic differences for review.
adapted = set("""4167597a 8e8541a5 2e14a2a5 ce532e8d b1108a9e f1e1b0fb
46975883 376ab34c 2b9adaa6 3526a65f f99c6c66 8b525b5b 510bee2f 192dc93c
bfe826c1 35921b95 1e4282bd f0d48afe aadaca3d 04be3da8 5ebc8adb
7db85005 3f7e77e6 f0de77f2 c12a4f72 efb6c6d5 40132196 99e7c5a8
606d9888 d0dc4550 e1d30ce5 88bda304 0d9fe154 eb99820d e071f220
33cfa527 9088b8a7 408fd682 ea80681e b13c6d9b 07e41c82 772270c7
1ec55aed""".split())
results = []

def save():
    (out / "report.json").write_text(json.dumps(results, indent=2, ensure_ascii=True) + "\n")
    (out / "candidate.patch").write_bytes(git("diff", "--binary", "--full-index", BASE, "HEAD").stdout)

for row in todo:
    sha = row["sha"]
    parents = git("rev-list", "--parents", "-n", "1", sha).stdout.decode().split()[1:]
    parent = parents[0]
    names = [p.decode("utf-8", "surrogateescape") for p in git("diff", "--name-only", "--no-renames", "-z", parent, sha).stdout.split(b"\0") if p]
    post = tree(sha)
    evidence = []
    remaining = []
    protected = []
    for path in names:
        patch = git("diff", "--no-renames", "--binary", "--full-index", parent, sha, "--", path).stdout
        if original.get(path) == stable.get(path):
            status = "FINAL_FILE_EQUAL"
        elif original.get(path) == post.get(path):
            status = "POSTIMAGE_EQUAL"
        elif patch and git("apply", "--reverse", "--check", "--index", "-", data=patch, check=False).returncode == 0:
            status = "REVERSE_MATCH_IN_TRIAL"
        elif not allowed(path):
            protected.append(path)
            status = "PROTECTED_DIFF"
        else:
            status = "SOURCE_DIFF"
            remaining.append(patch)
        evidence.append({"path": path, "status": status})
    if not remaining and not protected:
        outcome = "ALL_PATHS_ACCOUNTED"
    elif len(parents) != 1:
        outcome = "MERGE_REVIEW"
    elif sha[:8] in adapted:
        outcome = "PREVIOUS_ADAPTATION_REVIEW"
    elif not remaining:
        outcome = "PROTECTED_ONLY_REVIEW"
    else:
        patch = b"".join(remaining)
        a = git("apply", "--3way", "--index", "--whitespace=nowarn", "-", data=patch, check=False)
        if a.returncode != 0 or git("ls-files", "-u").stdout:
            git("reset", "--hard", "HEAD")
            git("clean", "-fd")
            outcome = "SOURCE_CONFLICT"
        elif git("diff", "--cached", "--quiet", check=False).returncode == 0:
            outcome = "PROTECTED_ONLY_REVIEW" if protected else "NO_SOURCE_CHANGE"
        else:
            git("commit", "-m", "Trial residual paths "+sha)
            outcome = "SOURCE_TRIAL_PROTECTED_PENDING" if protected else "SOURCE_TRIAL"
    results.append(dict(row, third_status=outcome, path_evidence=evidence))
    print("1.%03d %s %s source=%d protected=%d"%(row["number"],sha[:8],outcome,len(remaining),len(protected)),flush=True)
    if len(results)%20==0:
        save()
save()
counts=collections.Counter(r["third_status"] for r in results)
with open(os.environ["GITHUB_STEP_SUMMARY"],"a") as f:
    f.write("# Residual path-by-path review\n\n")
    f.write(f"Compared {len(results)}/{len(todo)} unresolved commits. All trial changes are isolated, not pushed.\n\n")
    for s,n in sorted(counts.items()):
        f.write(f"- {s}: {n}\n")
    f.write("\nExact and reverse matches are evidence, not proof of semantic parity. Protected differences and prior adaptations require review. See report.json and candidate.patch.\n")
