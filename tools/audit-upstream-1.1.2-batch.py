#!/usr/bin/env python3
"""Read-only trial of the fixed upstream release range in an isolated CI checkout."""
import collections
import json
import os
from pathlib import Path
import subprocess

BASE = "35150b80712b5f3fc3e65a1ff5b3599f17dc08de"
UPSTREAM = "refs/tags/audit-upstream-v3.12.0"
OUT = Path(os.environ["RUNNER_TEMP"]) / "upstream-batch"
OUT.mkdir(parents=True, exist_ok=True)
commits = json.loads(Path("tools/audit-upstream-1.1.2-commits.json").read_text())

def git(*args, data=None, check=True):
    return subprocess.run(["git", *args], input=data, capture_output=True, check=check)

def tree(ref):
    result = {}
    for entry in git("ls-tree", "-r", "-z", ref).stdout.split(b"\0"):
        if not entry:
            continue
        meta, name = entry.split(b"\t", 1)
        result[name.decode("utf-8", "surrogateescape")] = meta
    return result

def allowed(path):
    if path == "internal/config/version" or path.startswith("internal/config/version."):
        return False
    return path.startswith(("internal/", "frontend/src/", "tools/openapigen/")) or path in (
        "frontend/public/openapi.json", "docs/public/openapi.json"
    )

def esc(s):
    return s.replace("|", r"\|").replace("\n", " ")

def write(rows):
    counts = collections.Counter(r["status"] for r in rows)
    report = [
        "# Connect Hub 1.1.2 — batch upstream comparison",
        f"Baseline: {BASE}. Stable reference: 3x-ui v3.12.0.",
        "",
        "**Trial only. No changes were pushed to the working branch.**",
        "Exact final file equality and reverse patch checks are evidence, not proof of semantic parity.",
        "Clean patch candidates are unreviewed and may still conflict semantically.",
        "",
        f"Processed: {len(rows)}/{len(commits)}",
        "",
    ]
    report.extend(f"- {k}: {v}" for k, v in sorted(counts.items()))
    report += ["", "| Number | Upstream | Status | Details |", "|---|---|---|---|"]
    for row in rows:
        sha = row["sha"]
        report.append(f'| 1.{row["number"]} | [{sha[:8]}](https://github.com/MHSanaei/3x-ui/commit/{sha}) {esc(row["subject"])} | {row["status"]} | {esc(row["detail"])} |')
    (OUT / "report.md").write_text("\n".join(report) + "\n")
    (OUT / "report.json").write_text(json.dumps(rows, indent=2, ensure_ascii=True) + "\n")
    (OUT / "candidate.patch").write_bytes(git("diff", "--cached", "--binary", "--full-index").stdout)
    return counts

assert len(commits) == 296 and len({c["sha"] for c in commits}) == 296
assert git("rev-parse", "HEAD^").stdout.decode().strip() == BASE
assert not git("status", "--porcelain").stdout
baseline = tree(BASE)
stable = tree(UPSTREAM)
rows = []
for number, item in enumerate(commits, 1):
    sha = item["sha"]
    parents = git("rev-list", "--parents", "-n", "1", sha).stdout.decode().split()[1:]
    detail = ""
    if len(parents) != 1:
        status = "REVIEW_MERGE"
        detail = "Merge commit; review its net changes, avoid duplicate application."
    else:
        parent = parents[0]
        paths = [p.decode("utf-8", "surrogateescape") for p in git("diff", "--name-only", "--no-renames", "-z", parent, sha).stdout.split(b"\0") if p]
        patch = git("diff", "--no-renames", "--no-ext-diff", "--binary", "--full-index", parent, sha).stdout
        if not patch:
            status, detail = "EMPTY", "No patch."
        elif git("apply", "--reverse", "--check", "--index", "-", data=patch, check=False).returncode == 0:
            status, detail = "REVERSE_MATCH", "Reverse patch matches trial tree; may include earlier trial imports."
        elif paths and all(baseline.get(p) == stable.get(p) for p in paths):
            status, detail = "FINAL_FILES_EQUAL", "All touched paths already equal the final stable tag in the original baseline."
        elif not all(allowed(p) for p in paths):
            status = "REVIEW_PROTECTED"
            detail = "Contains dependency, documentation, release, installer or other protected paths; not applied."
        elif git("apply", "--check", "--index", "-", data=patch, check=False).returncode == 0:
            git("apply", "--index", "--whitespace=nowarn", "-", data=patch)
            status, detail = "TRIAL_APPLIED", "Entire exact-context patch staged in disposable checkout; pending review and tests."
        else:
            status, detail = "REVIEW_CONFLICT", "Whole patch does not apply cleanly; no partial hunks applied."
    rows.append(dict(number=number, **item, status=status, detail=detail))
    print(f"1.{number:03} {sha[:8]} {status} {item['subject']}", flush=True)
    if number % 25 == 0:
        write(rows)
counts = write(rows)
with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as summary:
    summary.write("# Batch upstream audit\n\n")
    summary.write(f"Processed {len(rows)}/{len(commits)} upstream commits. No application changes pushed.\n\n")
    for k, v in sorted(counts.items()):
        summary.write(f"- {k}: {v}\n")
    summary.write("\nSee report.md, report.json and candidate.patch in the artifact. Trial patches still require review.\n")
