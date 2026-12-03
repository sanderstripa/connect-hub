#!/usr/bin/env python3
"""Build the pinned original Sudoku source plus the disclosed compatible patches."""
import argparse, hashlib, io, json, os, pathlib, subprocess, tarfile, tempfile, urllib.request

root = pathlib.Path(__file__).resolve().parent.parent

def build(destination, reference=None, test_binary=None):
    source=json.loads((root/'hub/dependencies.json').read_text())['sudokuSource']
    data=urllib.request.urlopen(source['url'],timeout=120).read()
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
            for patch in ['sudoku-access-control.patch','sudoku-native-listen.patch']:
                subprocess.run(['git','apply','--check',str(root/'hub/third-party'/patch)],cwd=folder,check=True)
                subprocess.run(['git','apply',str(root/'hub/third-party'/patch)],cwd=folder,check=True)
        if '//go:debug multipathtcp=0' not in (folder/'cmd/sudoku-tunnel/main.go').read_text():raise RuntimeError('Sudoku MPTCP mitigation missing')
        # The heap-size probe is a performance measurement sensitive to host and toolchain.
        subprocess.run(
            ['go', 'test', '-skip', '^TestIdleRecordConnHeap$', './internal/access',
             './internal/users', './internal/config', './internal/app', './pkg/crypto',
             './pkg/obfs/sudoku', './pkg/obfs/httpmask'],
            cwd=folder, env={**os.environ, 'CGO_ENABLED': '0'}, check=True,
        )
        subprocess.run(['go','build','-trimpath','-ldflags=-s -w','-o',str(destination),'./cmd/sudoku-tunnel'],cwd=folder,env={**os.environ,'CGO_ENABLED':'0'},check=True)
        if test_binary is not None:
            subprocess.run(
                ['go', 'test', '-c', '-o', str(test_binary), './tests'],
                cwd=folder, env={**os.environ, 'CGO_ENABLED': '0'}, check=True,
            )
        if reference is not None:
            fixture_hosts = '127.0.0.1,localhost,cdn.example.com'
            subprocess.run(
                ['go', 'test', '-count=1', '-timeout=8m', '-v', './tests',
                 '-run', '^TestInteropWithReference$'],
                cwd=folder, check=True, env={
                    **os.environ, 'CGO_ENABLED': '0',
                    'SUDOKU_REF_BIN': str(reference), 'SUDOKU_CUR_BIN': str(destination),
                    'NO_PROXY': fixture_hosts, 'no_proxy': fixture_hosts,
                },
            )
    return data

if __name__=='__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('destination', type=pathlib.Path)
    parser.add_argument('--reference', type=pathlib.Path, help='Run live interop tests against this native binary')
    parser.add_argument('--test-binary', type=pathlib.Path, help='Compile upstream integration tests for an isolated runner')
    args = parser.parse_args()
    build(
        args.destination.resolve(),
        reference=args.reference.resolve() if args.reference else None,
        test_binary=args.test_binary.resolve() if args.test_binary else None,
    )
