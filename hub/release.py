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
