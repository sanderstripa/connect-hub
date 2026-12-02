# Connect Hub 1.1.2 verification

Baseline: `b571da8ac0b94ca8673c88bf1831a845057726d4` (main).
The three Grok documents were taken from `4a6ec460686477c2a1ffdb880cb64b5f17a11ae8`. Their compatibility claims are historical inputs.

## 2. Sudoku

| Item | Task | Existing implementation and checks | Current evidence | Status |
| --- | --- | --- | --- | --- |
| 2.1 | Identify source revision | `hub/dependencies.json` pins the archive and checksum | Downloaded and verified revision `b1d1f0e767653d2c70e2ff814a01264c7dedf1f4` via `hub/build-sudoku.py` | ✅ |
| 2.2 | Compare bundled and original core | Checksum-verified upstream archive, two disclosed patches and MPTCP assertion | Applied both patches, passed access/users/config/app suites and built the Linux executable | ✅ |
| 2.3 | AEAD, tables and padding | Validation, exports and real SOCKS fixture | Direct Linux traffic passed for both AEAD algorithms and the explicit unencrypted mode, all four table modes, single and multiple custom tables, and padding endpoints 0 and 100. Passed API edits and live traffic, including rejecting negative, inverted and above-limit padding with existing keys and settings still in use. Added regression cases in `hub/native-sudoku-smoke.py`. Padding distribution under sustained load remains open. | 🟡 |
| 2.4 | TLS, HTTPMask and fallback | Managed HTTPS integration test and HTTPMask configuration | Direct Linux traffic passed with legacy, poll, WS and auto server with stream client. The packaged Nginx/core passed the managed HTTPS test with strict test CA verification. A direct local fallback connection reached the registered reverse route. Additional fallback and proxy combinations remain open. | 🟡 |
| 2.5 | Native transports | SOCKS TCP/UDP fixture | Direct Linux TCP and UoT round trips passed. Pure Downlink and multiplex combinations forwarded HTTP. Native Reverse delivered HTTP to a client-side fixture on a separate local listener. | 🟡 |
| 2.6 | Routing and reverse proxy | Managed entry and client routing | Local HTTP forwarding and the packaged Nginx reverse proxy passed. Native Reverse forwarded local HTTP directly and through the fallback port. External proxy scenarios remain open. | 🟡 |
| 2.7 | Key lifecycle and export | Native key storage, API and subscription tests | Focused Go and frontend tests passed. Two panel-managed inbounds and three test keys passed live TCP and UDP checks, including access isolation, disable/enable and revocation. Device QR scans remain open. | 🟡 |
| 2.8 | Configuration import/export | Profile routes and config exports | Focused Go tests passed. The signed panel YAML matched the downloaded file and mihomo sent real TCP/HTTP traffic through it. Other third-party round trips remain open. | 🟡 |
| 2.9 | Supported clients | Historical compatibility inventory | Tested Linux amd64 compatible core v0.7.1. The mihomo Linux CLI also forwarded real traffic. Windows, Android, iOS and Linux GUI clients still need execution. | 🟡 |
| 2.10 | Performance and recovery | Existing restart scenario in `hub/smoke.py` | A delayed TCP relay passed 40 transfers of 64 KiB with eight concurrent requests. The same client process established a new stream after a relay disconnect and a server restart. Packet-loss tests and a long soak remain open. | 🟡 |
| 2.11 | Russian network testing | Test design from the historical audit | No Russian-network endpoint or test device is available. Local traffic cannot establish this result. | 🔵 |
| 2.12 | Final compatibility matrix | Historical static matrix | Runtime evidence for the tested Linux client is recorded below. Other clients remain unverified. | 🟡 |

| Client | Verified on Linux amd64 loopback | Still open |
| --- | --- | --- |
| sudoku-ui compatible CLI `core-v0.7.1` | TCP, UoT, ChaCha20-Poly1305, AES-128-GCM, none, all four table modes, custom table and custom tables, padding 0 and 100, legacy/poll/WS/auto-server–stream-client, Pure Downlink, multiplex | Full combinations, long-running traffic, disconnect/recovery and realistic network impairment |
| mihomo v1.19.27 | Imported signed YAML from the panel, forwarded TCP/HTTP with ChaCha20-Poly1305 and prefer_ascii | Other modes and mobile clients |
| Hiddify core v5.9.15 | Confirmed with_sudoku tag and native JSON accepted up to network initialization. Native short-link input was rejected. | Sandbox denied netlink socket creation before runtime. |
| Sudoku Desktop, Sudodroid, Anywhere and CMFA | — | Target platforms, exact versions, imports and supported mode results |

### Build and test details

- Go 1.27.4 and Node 26.14.0 on Debian 13 (Linux amd64). Frontend production build passed. Nine focused frontend tests passed using the existing unit and component projects after excluding the Storybook plugin from a temporary local config. The sandbox rejects Storybook’s network-interface enumeration.
- `hub/build-nginx.py` now reads static OpenSSL linker dependencies via pkg-config when available. The Debian 13 package rebuilt successfully after adding the required compression libraries and redistribution notices.
- `CONNECT_HUB_MANAGED_HTTPS_TEST=1 XUI_BIN_FOLDER="$PWD/dist/connect-hub/bin" go test -count=1 -v ./internal/sudoku -run TestManagedHTTPSRealCore` passed against the built binaries.
- A user-space relay introduced a 25 ms delay per forwarded chunk and intentionally closed established streams. Kernel packet-loss emulation was unavailable because opening a netlink socket is denied.

- The normal Linux smoke suite passed its transport and key-management assertions, then stopped at the inbound traffic-counter assertion. A separate local socket probe failed at `socket(AF_UNIX)` with EPERM. The same sandbox denies the Unix state socket used to scrape native core counters, so CI must run the full suite with Unix sockets available.

### External client and network run

Use an isolated panel with synthetic keys and an HTTP and UDP destination controlled by the test operator. Record the panel and core revisions, client version and platform, import method, tested settings and traffic result. For device tests, import the panel's native link or YAML and scan the QR with each applicable app. Repeat after key revocation and core restart. For Russian-network tests, record carrier and access type, use an authorized test endpoint and repeat the same cases across the available networks. Keep simulated impairment measurements separately labelled.

## 3. Third-party clients

The audit inventory (3.1–3.5) identified the candidates. Linux runtime evidence is in the matrix above. The existing regular Sudoku editor already has a recommended preset, custom table rotation and an external controller field. The signed Clash YAML is usable as-is in the tested mihomo build. No duplicate preset, YAML export, table editor or controller setting is needed. Hiddify CLI accepted the shape of the native JSON but could not start in this sandbox. Broader compatibility, per-client handshake metadata and external dashboard integration remain unverified. No new experiment was enabled. Status for 3.6: 🟡.

## 4. Xray selection and geodata

The published 1.1.1 Linux archive was downloaded and matched its release checksum. In an isolated install, switching its core and geodata to the verified Xray 26.11.9 assets and updating the panel reverted Xray to 26.10.21 and changed both geodata digests. The fix in `hub/install.sh` preserves active regular Xray and geodata files during update. The same test then retained 26.11.9 and all three hashes. `hub/smoke.py` now checks the active executable version and all three byte digests across panel update. An independent configuration and systemd restart check remains pending. Status: 🟡.

Sections 5–14 remain open until the corresponding runtime or review evidence is recorded. No 1.1.2 tag or stable release has been created.
