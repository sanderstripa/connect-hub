#!/usr/bin/env python3
"""Integrate whole outstanding commits, not arbitrary independently merged files."""
import collections
import json
import os
from pathlib import Path
import subprocess
import tempfile

BASE = "5d97a2c693ece86a4ba3ca7b61bf3e4c92d89767"
OLD = "refs/tags/audit-upstream-v3.11.0"
NEW = "refs/tags/audit-upstream-v3.12.0"
OUT = Path(os.environ["RUNNER_TEMP"]) / "remaining-point1"
OUT.mkdir(parents=True, exist_ok=True)
REGISTER = Path("docs/1.1.2-upstream-batch-register.json")
RED = [2,4,6,18,19,22,24,25,26,36,42,48,50,51,53,54,57,63,64,68,70,71,72,73,75,77,78,82,83,86,87,88,91,93,100,102,109,110,117,119,122,124,126,127,128,135,137,139,140,143,148,149,150,151,154,155,156,157,165,173,176,177,178,180,183,193,194,199,201,202,203,205,206,208,210,212,213,214,215,216,217,218,221,223,224,225,226,227,231,232,233,234,236,237,240,243,250,251,252,254,255,261,264,265,266,268,273,274,275,281,285,286,287,288,291,294,295,296]

def git(*args, data=None, check=True):
    return subprocess.run(["git",*args], input=data, capture_output=True, check=check)

def tree(ref):
    result={}
    for entry in git("ls-tree","-r","-z",ref).stdout.split(b"\0"):
        if not entry:
            continue
        meta,name=entry.split(b"\t",1)
        mode,kind,sha=meta.decode().split()
        result[name.decode("utf-8","surrogateescape")]=(mode,kind,sha)
    return result

def blob(entry):
    return git("cat-file","blob",entry[2]).stdout

def eligible(path):
    # Do not silently replace product-specific layout, runtime ownership rules,
    # installers, version metadata, CI permissions, dependencies or brand assets.
    if path.startswith(("hub/","internal/config/","internal/hub/","internal/sudoku/","frontend/src/pages/clients/ClientsPage.css","frontend/src/pages/dashboard/","frontend/src/pages/overview/","frontend/src/pages/settings/","frontend/src/components/layout/","frontend/src/components/navigation/")):
        return False
    return path.startswith(("internal/","frontend/src/","frontend/tools/","tools/openapigen/","docs/content/docs/","docs/lib/xray/")) or path in ("docs/public/openapi.json","frontend/public/openapi.json")

def merge_bytes(base, ours, theirs):
    if any(b"\0" in b for b in (base,ours,theirs)):
        return None
    with tempfile.TemporaryDirectory() as d:
        files=[Path(d)/n for n in ("ours","base","theirs")]
        for f,b in zip(files,(ours,base,theirs)):
            f.write_bytes(b)
        r=git("merge-file","-p","--diff3",*map(str,files),check=False)
        return r.stdout if r.returncode==0 else None

def write(path, entry, content):
    f=Path(path)
    f.parent.mkdir(parents=True,exist_ok=True)
    f.write_bytes(content)
    f.chmod(0o755 if entry[0]=="100755" else 0o644)
    git("add","--",path)

def patch_for(parent,sha,path):
    return git("diff","--no-renames","--full-index","--binary",parent,sha,"--",path).stdout

def evaluate(row,stable):
    sha=row["sha"]
    parents=git("rev-list","--parents","-n","1",sha).stdout.decode().split()[1:]
    if len(parents)!=1:
        return {"number":row["number"],"sha":sha,"outcome":"MERGE_REVIEW","paths":[]}
    parent=parents[0]
    before,after,local=tree(parent),tree(sha),tree("HEAD")
    paths=[p.decode("utf-8","surrogateescape") for p in git("diff","--name-only","--no-renames","-z",parent,sha).stdout.split(b"\0") if p]
    evidence=[]
    changes={}
    for path in paths:
        a,b,c,z=before.get(path),after.get(path),local.get(path),stable.get(path)
        # Exact final or postimage, including deletion, establishes file evidence.
        if c==z:
            state="STABLE_EQUAL"
        elif c==b:
            state="POSTIMAGE_EQUAL"
        elif patch_for(parent,sha,path) and git("apply","--reverse","--check","--index","-",data=patch_for(parent,sha,path),check=False).returncode==0:
            state="REVERSE_MATCH"
        elif not eligible(path):
            state="PROTECTED_REVIEW"
        elif c==a and b is None and z is None:
            changes[path]=(None,None)
            state="DELETE"
        elif c==a and b and z and b[:2] in (("100644","blob"),("100755","blob")):
            # Advance directly to stable, not an earlier version of this file.
            if b==z:
                changes[path]=(z,blob(z))
                state="ADVANCE"
            elif a and z[:2]==a[:2]:
                data=merge_bytes(blob(a),blob(c),blob(z))
                if data is not None:
                    changes[path]=(z,data)
                    state="ADVANCE"
                else:
                    state="CONFLICT"
            else:
                state="STRUCTURAL_REVIEW"
        elif all(x and x[0] in ("100644","100755") and x[1]=="blob" for x in (a,b,c,z)):
            result=merge_bytes(blob(a),blob(c),blob(b))
            if result==blob(c):
                state="ALREADY_CONTAINS"
            elif result is not None:
                # Avoid resurrecting changes deleted again before the stable tag.
                # Prefer a clean final-state merge from the release boundary.
                release_base=release_old.get(path)
                final=merge_bytes(blob(release_base),blob(c),blob(z)) if release_base and release_base[1]=="blob" else None
                if final is not None:
                    if final!=blob(c):
                        changes[path]=(c,final)
                        state="FINAL_MERGE"
                    else:
                        state="ALREADY_CONTAINS_FINAL"
                elif b==z:
                    changes[path]=(c,result)
                    state="COMMIT_MERGE"
                else:
                    state="CONFLICT"
            else:
                state="CONFLICT"
        else:
            state="STRUCTURAL_REVIEW"
        evidence.append({"path":path,"state":state})
    blocked=[x for x in evidence if x["state"] in ("CONFLICT","PROTECTED_REVIEW","STRUCTURAL_REVIEW")]
    if blocked:
        # Never leave half of a feature in the candidate.
        outcome="NEEDS_REVIEW"
    elif changes:
        for path,(entry,content) in changes.items():
            if entry is None:
                git("rm","--",path)
            else:
                write(path,entry,content)
        git("diff","--cached","--check")
        if git("diff","--cached","--quiet",check=False).returncode:
            git("commit","-m",f"Audit 1.{row['number']}: integrate complete stable path set")
            outcome="CANDIDATE_COMMIT"
        else:
            outcome="ACCOUNTED"
    else:
        outcome="ACCOUNTED"
    return {"number":row["number"],"sha":sha,"outcome":outcome,"paths":evidence,"changes":list(changes) if not blocked else []}

assert git("rev-parse","HEAD").stdout.decode().strip()==BASE
assert not git("status","--porcelain").stdout
release_old=tree(OLD)
stable=tree(NEW)
rows=json.loads(REGISTER.read_text())
assert len(rows)==296 and len(set(RED))==len(RED)
results=[]
# Multiple rounds permit dependency-bearing complete commits to make later
# patches clean without launching a separate CI for each change.
pending=[r for r in rows if r["number"] in RED]
for round_no in range(3):
    next_pending=[]
    progress=0
    for row in pending:
        r=evaluate(row,stable)
        r["round"]=round_no+1
        results.append(r)
        print(f"1.{r['number']} {r['outcome']} paths={len(r['paths'])} changes={len(r.get('changes',[]))}",flush=True)
        if r["outcome"]=="CANDIDATE_COMMIT":
            progress+=1
        elif r["outcome"] not in ("ACCOUNTED",):
            next_pending.append(row)
    pending=next_pending
    if not progress:
        break
final={r["number"]:r for r in results}
assert set(final)==set(RED)
(OUT/"report.json").write_text(json.dumps(list(final.values()),indent=2)+"\n")
(OUT/"candidate.patch").write_bytes(git("diff","--binary","--full-index",BASE,"HEAD").stdout)
(OUT/"base.txt").write_text(BASE+"\n")
with open(os.environ["GITHUB_STEP_SUMMARY"],"a") as f:
    f.write("# Remaining point 1 integration\n\n")
    for status,count in sorted(collections.Counter(r["outcome"] for r in final.values()).items()):
        f.write(f"- {status}: {count}\n")
    f.write("\n| Position | Candidate status | Changed files | Remaining paths |\n|---|---|---:|---|\n")
    for n,r in sorted(final.items()):
        blocked=[p["path"] for p in r["paths"] if p["state"] in ("CONFLICT","PROTECTED_REVIEW","STRUCTURAL_REVIEW")]
        f.write(f"| 1.{n} | {r['outcome']} | {len(r.get('changes',[]))} | {', '.join(blocked)} |\n")
