# Compatible Sudoku Core source and notices

The core is built from checksum-pinned original Sudoku v0.5.2-2 source plus the disclosed
patches below. The compatible core-v0.7.1 client from sanderstripa/sudoku-ui,
release built from upstream v0.5.2-1, remains an interoperability
test reference. Original Sudoku by saba and
contributors: https://github.com/SUDOKU-ASCII/sudoku, GPL-3.0-or-later with the
original naming/association notice retained in SUDOKU-LICENSE. Compatibility
modifications by Sander Stripa and contributors are in sudoku-access-control.patch.
The additional Connect Hub sudoku-native-listen.patch adds an optional local
listen address matching the standard inbound field. It does not change the wire
protocol. Registered device hashes form an exact whitelist in the server config.
Connect Hub is independent; no endorsement by the original Sudoku authors is implied.

Each native package includes SUDOKU-original-source.tar.gz at original revision
1c3dd09548992194842f394e0155d26ae1847576, its LICENSE, and all four patches. To rebuild
the compatible core on Linux, use Go 1.27.4 and its source go.mod/go.sum:

```bash
tar -xzf SUDOKU-original-source.tar.gz
cd sudoku-1c3dd09548992194842f394e0155d26ae1847576
git apply ../hub/third-party/sudoku-access-control.patch
git apply ../hub/third-party/sudoku-native-listen.patch
git apply ../hub/third-party/sudoku-build-version.patch
git apply ../hub/third-party/sudoku-graceful-shutdown.patch
go test ./internal/access ./internal/app ./internal/tunnel
CGO_ENABLED=0 go build -trimpath -ldflags '-s -w -X github.com/SUDOKU-ASCII/sudoku/internal/controller.BuildVersion=v0.5.2-2' -o sudoku ./cmd/sudoku-tunnel
```

The URL, source/archive digests and patch revision are recorded in
hub/dependencies.json and BUILD.json. The source and patch accompany the binary;
the above recipe mirrors hub/build-sudoku.py. Native binary
byte reproducibility has not been asserted. No code from existing personal
Sudoku installations is read or copied.

The build verifies the architecture-specific official v0.5.2-2 release archive and uses its binary as an independent process-level interoperability reference. The shipped server remains the source-built compatible variant to preserve key enforcement.
