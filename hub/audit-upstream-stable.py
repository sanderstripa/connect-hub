"""Stable release three-way audit. Generates an unreviewed candidate in an isolated branch."""
import collections
import json
import pathlib
import subprocess
import tempfile

BASE = "c621ba9014a6aa21fd7c9ecf45655e44e24ebf13"
STABLE = "0ed4e0355cf1fe94a396d60cb637745a2ded28ec"
PROTECTED = (
    "frontend/src/layouts/",
    "frontend/src/pages/index/",
    "frontend/src/pages/inbounds/list/",
    "frontend/src/pages/inbounds/InboundsPage",
    "frontend/src/pages/clients/ClientsPage",
    "frontend/src/generated/",
    "internal/web/translation/",
    "internal/config/version",
)
SUFFIXES = {".go", ".ts", ".tsx", ".css", ".json", ".html", ".tmpl", ".yaml", ".yml"}

def git(*args):
    return subprocess.check_output(["git", *args])

def tree(rev):
    entries = {}
    for entry in git("ls-tree", "-r", "-z", rev).split(b"\0"):
        if not entry:
            continue
        meta, name = entry.split(b"\t", 1)
        mode, kind, oid = meta.decode().split()
        entries[name.decode()] = (mode, kind, oid)
    return entries

def blob(entry):
    return git("cat-file", "blob", entry[2])

def eligible(path):
    return (
        path.startswith(("internal/", "frontend/src/"))
        and pathlib.PurePosixPath(path).suffix in SUFFIXES
        and not path.startswith(PROTECTED)
    )

ours_rev = git("rev-parse", "HEAD").decode().strip()
before, after, ours = tree(BASE), tree(STABLE), tree(ours_rev)
rows = []
for name in sorted(before.keys() | after.keys()):
    old, new, local = before.get(name), after.get(name), ours.get(name)
    if old == new:
        continue
    row = {"path": name, "base": old, "stable": new, "hub": local}
    if local == new:
        row["status"] = "identical"
    elif not eligible(name):
        row["status"] = "manual_protected_or_non_source"
    elif new is None or (local is None and old is not None):
        row["status"] = "manual_deletion"
    elif any(x and x[:2] != ("100644", "blob") for x in (old, new, local)):
        row["status"] = "manual_non_regular"
    elif local == old:
        dest = pathlib.Path(name)
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(blob(new))
        row["status"] = "candidate_copy"
    elif old is None or local is None:
        row["status"] = "manual_add_add"
    else:
        with tempfile.TemporaryDirectory() as work:
            files = [pathlib.Path(work, n) for n in ("ours", "base", "stable")]
            for file, entry in zip(files, (local, old, new)):
                file.write_bytes(blob(entry))
            result = subprocess.run(
                ["git", "merge-file", "-p", "--diff3", *map(str, files)],
                capture_output=True,
                check=False,
            )
        if result.returncode:
            row["status"] = "manual_conflict"
        elif result.stdout == blob(local):
            row["status"] = "already_merged_by_three_way"
        else:
            pathlib.Path(name).write_bytes(result.stdout)
            row["status"] = "candidate_merge"
    rows.append(row)
counts = dict(collections.Counter(row["status"] for row in rows))
report = {
    "scope": "All net tracked-file changes between upstream stable v3.11.0 and v3.12.0",
    "base": BASE, "stable": STABLE, "hub": ours_rev,
    "warning": "Candidate only. No semantic parity claim. Protected paths, conflicts, deletions and dependency compatibility require review. No production merge or release.",
    "counts": counts, "files": rows,
}
path = pathlib.Path("docs/1.1.2-upstream-source-audit.json")
path.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n")
print(json.dumps(counts, indent=2))
for row in rows:
    if row["status"].startswith("manual_"):
        print(row["status"], row["path"])
