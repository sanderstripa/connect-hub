#!/usr/bin/env bash
set -euo pipefail
[[ $EUID == 0 ]] || { echo 'Connect Hub update requires root.' >&2; exit 1; }
status=${XUI_UPDATE_STATUS_FILE:-/etc/connect-hub/update-status.json}
[[ $status == /etc/connect-hub/update-status.json && -f /etc/connect-hub/.connect-hub-owned ]] || { echo 'Managed Connect Hub installation required.' >&2; exit 1; }
finish() {
 local result=$?
 trap - EXIT
 python3 - "$status" "${XUI_UPDATE_RUN_ID:-}" "$result" <<'PY'
import json,os,pathlib,sys,time
path=pathlib.Path(sys.argv[1]);code=int(sys.argv[3])
temporary=path.with_suffix('.tmp')
temporary.write_text(json.dumps(dict(runId=sys.argv[2],state='success' if code==0 else 'failed',exitCode=code,finishedAt=int(time.time()))))
os.chmod(temporary,0o600);temporary.replace(path)
PY
 [[ -z ${temporary_dir:-} ]] || rm -rf -- "$temporary_dir"
 exit "$result"
}
trap finish EXIT
# Record the operation before downloading so reopening the panel shows it.
python3 - "$status" "${XUI_UPDATE_RUN_ID:-}" <<'PENDING'
import json,os,pathlib,sys
path=pathlib.Path(sys.argv[1])
temporary=path.with_suffix('.tmp')
temporary.write_text(json.dumps(dict(runId=sys.argv[2],state='pending',exitCode=0,finishedAt=0)))
os.chmod(temporary,0o600);temporary.replace(path)
PENDING
case $(uname -m) in
 x86_64) arch=amd64 ;;
 aarch64|arm64) arch=arm64 ;;
 *) echo 'Unsupported Connect Hub architecture.' >&2; exit 1 ;;
esac
version=$(python3 - "$arch" "${XUI_UPDATE_TAG:-}" <<'CONNECT_HUB_RELEASE_PY'
#!/usr/bin/env python3
"""Resolve an installable Connect Hub GitHub release; never execute remote scripts."""
import json,re,sys,urllib.error,urllib.request,urllib.parse

API='https://api.github.com/repos/sanderstripa/connect-hub/releases'
TAG=re.compile(r'v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?')

def get(url):
    with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Connect-Hub-updater','Accept':'application/vnd.github+json'}),timeout=30) as response:
        return json.load(response)

def installable(release,arch):
    tag=release.get('tag_name','')
    names={asset.get('name') for asset in release.get('assets',[])}
    return not release.get('draft') and bool(TAG.fullmatch(tag)) and {'SHA256SUMS',f'connect-hub-linux-{arch}.tar.gz'}<=names

WEB='https://github.com/sanderstripa/connect-hub/releases'
STABLE=re.compile(r'v[0-9]+\.[0-9]+\.[0-9]+')

def public_release(arch,tag=''):
    # No REST API quota is needed to follow GitHub's canonical stable URL.
    if not tag:
        with urllib.request.urlopen(urllib.request.Request(WEB+'/latest',headers={'User-Agent':'Connect-Hub-updater'}),timeout=30) as response:
            location=response.geturl()
        parsed=urllib.parse.urlsplit(location)
        prefix='/sanderstripa/connect-hub/releases/tag/'
        if (parsed.scheme,parsed.netloc)!=('https','github.com') or parsed.query or parsed.fragment or not parsed.path.startswith(prefix):
            raise ValueError('Invalid public release redirect')
        tag=parsed.path[len(prefix):]
        if not STABLE.fullmatch(tag):raise ValueError('Invalid stable release tag')
    if not TAG.fullmatch(tag):raise ValueError('Invalid public release tag')
    with urllib.request.urlopen(urllib.request.Request(WEB+'/download/'+tag+'/SHA256SUMS',headers={'User-Agent':'Connect-Hub-updater'}),timeout=30) as response:
        if urllib.parse.urlsplit(response.geturl()).scheme!='https':raise ValueError('Insecure release manifest redirect')
        manifest=response.read(65536).decode('ascii')
    name=f'connect-hub-linux-{arch}.tar.gz'
    matches=[parts[0] for line in manifest.splitlines() if len(parts:=line.split())==2 and parts[1]==name and re.fullmatch('[a-f0-9]{64}',parts[0])]
    if len(matches)!=1:raise ValueError('Missing unique release checksum')
    return tag

def resolve(arch='amd64',tag='',fetch=get,fallback=public_release):
    if arch not in ('amd64','arm64'):raise ValueError('Unsupported architecture')
    try:
        return resolve_api(arch,tag,fetch)
    except (urllib.error.URLError, TimeoutError) as error:
        if isinstance(error,urllib.error.HTTPError) and error.code not in (403,429,500,502,503,504):raise
        if tag=='dev-latest':raise
        return fallback(arch,tag)

def resolve_api(arch,tag,fetch):
    if tag:
        if not TAG.fullmatch(tag) and tag!='dev-latest':raise ValueError('Invalid Connect Hub release tag')
        release=fetch(API+'/tags/'+tag)
        if tag=='dev-latest':
            if release.get('draft') or not {'SHA256SUMS',f'connect-hub-linux-{arch}.tar.gz'}<={a.get('name') for a in release.get('assets',[])}:raise ValueError('No installable Connect Hub development release')
        elif not installable(release,arch):raise ValueError('Release has no verified package for this architecture')
        return release['tag_name']
    try:
        stable=fetch(API+'/latest')
    except urllib.error.HTTPError as error:
        if error.code!=404:raise
    else:
        if installable(stable,arch):return stable['tag_name']
    # GitHub /latest excludes prereleases. During alpha, choose the newest
    # published installable prerelease, skipping drafts and partial uploads.
    for release in fetch(API+'?per_page=100'):
        if installable(release,arch):return release['tag_name']
    raise ValueError('No installable Connect Hub release is published')

if __name__=='__main__':
    try:print(resolve(sys.argv[1] if len(sys.argv)>1 else 'amd64',sys.argv[2] if len(sys.argv)>2 else ''))
    except Exception as error:raise SystemExit(f'Connect Hub release lookup failed: {error}')
CONNECT_HUB_RELEASE_PY
)
base=https://github.com/sanderstripa/connect-hub/releases/download/$version
temporary_dir=$(mktemp -d /tmp/connect-hub-update.XXXXXXXX);touch "$temporary_dir/.connect-hub-temporary"
archive_name=connect-hub-linux-$arch.tar.gz
archive=$temporary_dir/$archive_name
curl --fail --location --proto '=https' --proto-redir '=https' --retry 3 --output "$temporary_dir/SHA256SUMS" "$base/SHA256SUMS"
checksum=$(python3 - "$temporary_dir/SHA256SUMS" "$archive_name" <<'PY'
import pathlib,re,sys
entries=[line.split() for line in pathlib.Path(sys.argv[1]).read_text().splitlines()]
matches=[p[0] for p in entries if len(p)==2 and p[1]==sys.argv[2]]
if len(matches)!=1 or not re.fullmatch('[a-f0-9]{64}',matches[0]):raise SystemExit('Invalid release checksum manifest')
print(matches[0])
PY
)
curl --fail --location --proto '=https' --proto-redir '=https' --retry 3 --output "$archive" "$base/$archive_name"
printf '%s  %s\n' "$checksum" "$archive" | sha256sum --check --status
tar -xzf "$archive" -C "$temporary_dir" connect-hub/hub/install.sh
bash "$temporary_dir/connect-hub/hub/install.sh" --package "$archive" --sha256 "$checksum" --update
