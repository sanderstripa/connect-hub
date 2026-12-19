#!/usr/bin/env python3
"""Build the pinned original Sudoku source plus the disclosed compatible patches."""
import hashlib, io, json, os, pathlib, subprocess, tarfile, tempfile
from download import download

root = pathlib.Path(__file__).resolve().parent.parent

def build(destination):
    lock=json.loads((root/'hub/dependencies.json').read_text())
    source=lock['sudokuSource']
    data=download(source['url'])
    if hashlib.sha256(data).hexdigest()!=source['sha256']:raise RuntimeError('Sudoku source checksum mismatch')
    with tempfile.TemporaryDirectory(prefix='connect-hub-sudoku-') as temp:
        folder=pathlib.Path(temp)
        with tarfile.open(fileobj=io.BytesIO(data)) as archive:
            for member in archive.getmembers():
                relative=pathlib.PurePosixPath(*pathlib.PurePosixPath(member.name).parts[1:])
                if not relative.parts:continue
                if relative.is_absolute() or '..' in relative.parts or member.issym() or member.islnk():raise RuntimeError('Unsafe source archive')
                path=folder.joinpath(*relative.parts)
                if member.isdir():path.mkdir(parents=True,exist_ok=True)
                elif member.isfile():
                    path.parent.mkdir(parents=True,exist_ok=True)
                    path.write_bytes(archive.extractfile(member).read())
            for patch in ['sudoku-access-control.patch','sudoku-native-listen.patch','sudoku-build-version.patch','sudoku-graceful-shutdown.patch']:
                subprocess.run(['git','apply','--check',str(root/'hub/third-party'/patch)],cwd=folder,check=True)
                subprocess.run(['git','apply',str(root/'hub/third-party'/patch)],cwd=folder,check=True)
        if '//go:debug multipathtcp=0' not in (folder/'cmd/sudoku-tunnel/main.go').read_text():raise RuntimeError('Sudoku MPTCP mitigation missing')
        subprocess.run(['go','test','./internal/access','./internal/users','./internal/config','./internal/app','./internal/controller','./internal/tunnel','./pkg/obfs/httpmask','./pkg/obfs/sudoku'],cwd=folder,env={**os.environ,'CGO_ENABLED':'0'},check=True)
        subprocess.run(['go','test','-short','./tests','-run','Test(Downlink|CustomTable|DirectionalCustomTable|UDPOverTCP|Fallback|ConcurrentPackedSessions|ReverseProxy|HTTPMaskProxy|UsersWhitelist|CodecMatrix)'],cwd=folder,env={**os.environ,'CGO_ENABLED':'0'},check=True)
        subprocess.run(['go','build','-trimpath','-ldflags=-s -w -X github.com/SUDOKU-ASCII/sudoku/internal/controller.BuildVersion='+source['version'],'-o',str(destination),'./cmd/sudoku-tunnel'],cwd=folder,env={**os.environ,'CGO_ENABLED':'0'},check=True)
        arch={'x86_64':'amd64','aarch64':'arm64'}[os.uname().machine]
        reference=lock['sudokuOfficialReference'][arch]
        official=download(reference['url'])
        if hashlib.sha256(official).hexdigest()!=reference['sha256']:
            raise RuntimeError('Official Sudoku reference checksum mismatch')
        with tarfile.open(fileobj=io.BytesIO(official)) as archive:
            members=[m for m in archive.getmembers() if m.isfile() and pathlib.PurePosixPath(m.name).name=='sudoku']
            if len(members)!=1:raise RuntimeError('Invalid official Sudoku archive')
            reference_bin=folder/'sudoku-reference'
            reference_bin.write_bytes(archive.extractfile(members[0]).read())
            reference_bin.chmod(0o755)
        subprocess.run(['go','test','./tests','-run','^TestInteropWithReference/(raw|legacy_mask|stream|poll|auto|ws)$','-count=1'],cwd=folder,
            env={**os.environ,'CGO_ENABLED':'0','SUDOKU_REF_BIN':str(reference_bin),'SUDOKU_CUR_BIN':str(destination),'SUDOKU_INTEROP_BULK_MB':'1'},check=True)
    return data

if __name__=='__main__':
    import sys
    build(pathlib.Path(sys.argv[1]).resolve())
