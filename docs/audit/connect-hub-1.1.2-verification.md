# Connect Hub 1.1.2 verification

Baseline: `b571da8ac0b94ca8673c88bf1831a845057726d4` (main).
The three Grok documents were taken from `4a6ec460686477c2a1ffdb880cb64b5f17a11ae8`. Their compatibility claims are historical inputs.

## 2. Sudoku

| Item | Task | Existing implementation and checks | Current evidence | Status |
| --- | --- | --- | --- | --- |
| 2.1 | Identify source revision | `hub/dependencies.json` pins the archive and checksum | Downloaded and verified revision `b1d1f0e767653d2c70e2ff814a01264c7dedf1f4` via `hub/build-sudoku.py` | ✅ |
| 2.2 | Compare bundled and original core | Checksum-verified upstream archive, two disclosed patches and MPTCP assertion | Applied both patches, passed access/users/config/app suites and built the Linux executable | ✅ |
| 2.3 | AEAD, tables and padding | Validation, exports and real SOCKS fixture | Direct Linux traffic passed for both AEAD algorithms and the explicit unencrypted mode, all four table modes, single and multiple custom tables, and padding endpoints 0 and 100. Passed API edits and live traffic, including rejecting negative, inverted and above-limit padding with existing keys and settings still in use. Added regression cases in `hub/native-sudoku-smoke.py`. On the checksum-verified source with both Connect Hub patches, the crypto and codec suites passed, including AEAD key updates, wire compatibility and nine 256 KiB output-statistics cases (0/10/100 for ASCII, entropy and custom). Six live TCP matrix cases with padding 5–25 each echoed 256 KiB byte for byte. `hub/build-sudoku.py` now runs the crypto and codec suites before packaging. | ✅ |
| 2.4 | TLS, HTTPMask and fallback | Managed HTTPS integration test and HTTPMask configuration | Direct Linux traffic passed with legacy, poll, WS and auto server with stream client. The packaged Nginx/core passed the managed HTTPS test with strict test CA verification. A direct local fallback connection reached the registered reverse route. Silent mode closed non-tunnel HTTP while the dedicated reverse route remained active. The patched upstream HTTPMask suite and five live edge, fallback and Auto routing tests also passed. External routing setups are tracked under 2.6. | ✅ |
| 2.5 | Native transports | SOCKS TCP/UDP fixture | Direct Linux TCP and UoT round trips passed. Pure Downlink and multiplex combinations forwarded HTTP. Native Reverse delivered HTTP to a client-side fixture on a separate local listener. The patched core passed all 208 upstream codec/transport matrix cases and the dedicated packed, concurrent, UoT stress and Reverse TCP tests. The two-way CLI interop matrix with v0.7.1 passed across the full run and an isolated rerun of the Host case. The first Host run sent the fixture through the inherited HTTP proxy and failed even in the reference-only control. The rerun excluded the loopback test host from the inherited proxy and passed all 16 workload/direction checks. | ✅ |
| 2.6 | Routing and reverse proxy | Managed entry and client routing | Local HTTP forwarding and the packaged Nginx reverse proxy passed. Native Reverse forwarded local HTTP directly and through the fallback port. The patched routing, rule and reverse suites passed, as did 12 live tests covering a separate TLS edge proxy, masked tunnels through that edge, subpaths, redirects, cookies, gzip, WebSocket and raw TCP. Real Russian-network coverage remains tracked under 2.11. | ✅ |
| 2.7 | Key lifecycle and export | Native key storage, API and subscription tests | Focused Go and frontend tests passed. Two panel-managed inbounds and three test keys passed live TCP and UDP checks, including access isolation, disable/enable and revocation. The native and signed YAML QR rendered by the real panel decoded byte-for-byte to their clipboard values. Both native clients imported the exact link and forwarded live traffic. Mobile camera/app checks are tracked under 2.9. | ✅ |
| 2.8 | Configuration import/export | Profile routes and config exports | Focused Go tests passed. The signed panel YAML matched the downloaded file and mihomo sent real TCP/HTTP traffic through it. A client launched from the untouched panel-generated compact URL also forwarded live traffic in both tested binaries. JSON, signed YAML and compact URI are each validated in their supported client workflow. The compact format does not encode the configurable padding range, which is preserved in JSON and YAML. Mobile apps are tracked under 2.9. | ✅ |
| 2.9 | Supported clients | Historical compatibility inventory | Tested native Linux and Windows amd64 CLI clients, Linux mihomo, and the Linux Sudoku Desktop import and core path. The exact link from the panel imported into the Desktop backend and its unmodified generated JSON carried HTTP through the official v0.5.2-1 core. Windows CLI two-way traffic passed in [GitHub Actions](https://github.com/sanderstripa/connect-hub/actions/runs/47027590847/job/143984221878). The checksum-verified Sudoku Desktop v0.2.5 release opened a visible window in CI on [Linux](https://github.com/sanderstripa/connect-hub/actions/runs/47048291442/job/144053454878) and [Windows](https://github.com/sanderstripa/connect-hub/actions/runs/47048291442/job/144053455253). The Anywhere Sudoku parser accepted a link generated by the current Connect Hub exporter in isolation on macOS. GUI import and live traffic, plus Android/iOS device checks, remain open. | 🟡 |
| 2.10 | Performance and recovery | Existing restart scenario in `hub/smoke.py` | A delayed TCP relay passed 40 transfers of 64 KiB with eight concurrent requests. The same client established a new stream after a relay disconnect and a server restart. One delayed TCP stream delivered all 120 ordered bytes over 120.2 seconds. With 200 ms simulated RTT, the multiplex stability test completed 860 requests over ten minutes. The longest HTTP 204 response took 579 ms. All six WAN tests passed, including half-close, carrier timeout and a 60-second upload with 16 concurrent workers and zero stalls. On Ubuntu 24.04, six live TCP codec matrix cases and packed UDP-over-TCP passed in an isolated Linux network namespace with 40 ms delay, 10 ms jitter and 1% packet loss. The first run reported 23 dropped packets. A follow-up exposed that dropping fixture UDP on the same interface can fail the test before it validates the TCP carrier. The CI test now impairs only TCP, while its local UDP fixture remains intact. The corrected test passed and recorded 17 TCP packet drops. [CI log](https://github.com/sanderstripa/connect-hub/actions/runs/47049859786/job/144058769553) | ✅ |
| 2.11 | Russian network testing | Test design from the historical audit | No Russian-network endpoint or test device is available. Local traffic cannot establish this result. | 🔵 |
| 2.12 | Final compatibility matrix | Historical static matrix | The matrix below records live Linux and Windows native clients, Linux Desktop backend import, and other device or artifact checks. Required coverage in 2.9 and 2.11 remains open. | 🟡 |

| Client and platform | Modes and type of evidence | Still open |
| --- | --- | --- |
| sudoku-ui compatible CLI `core-v0.7.1`, Linux amd64 | Two-way native CLI interop with the packaged Connect Hub core. Ran local TCP, UoT, ChaCha20-Poly1305, AES-128-GCM, none, all four table modes, single and multiple custom tables, padding 0 and 100, legacy, poll, WS, auto-server/stream-client, Pure Downlink and multiplex. Independent 208-case patched core test covered parameter combinations. | Real Russian networks |
| Official Sudoku CLI v0.5.2-1, Windows amd64 | SHA-256 verified official executable and real two-way traffic against a Windows build of the patched core on windows-2025. Interop exercised TCP and UoT across the upstream codec, framing and HTTPMask workloads. | Native GUI and real Russian networks |
| mihomo v1.19.27, Linux amd64 | Signed YAML import followed by live TCP/HTTP with ChaCha20-Poly1305 and prefer_ascii. | Other modes, Android GUI |
| Hiddify core v5.9.15, Linux amd64 | Confirmed with_sudoku tag and native JSON accepted up to network initialization. Native short-link input was rejected. | Sandbox denied netlink socket creation before runtime. |
| Sudoku Desktop v0.2.5, Linux amd64 | Official archive verified and visible window opened on Ubuntu 24.04 with Xvfb. Compiled its backend from the tagged source, imported the untouched panel link, generated its core JSON and passed real loopback HTTP using the checked official v0.5.2-1 Linux binary. | GUI import and live traffic |
| Sudoku Desktop v0.2.5, Windows amd64 | The SHA-256 verified official release opened its visible 4x4 sudoku window on windows-2025. | GUI import and live traffic |
| Sudodroid v0.3.4, Android | Official universal APK checksum verified and installed in an Android 11 emulator with ARM translation. Android 11 x86_64 installed the official APK, but ARM translation runs crashed with SIGILL (ARM64) and SIGSEGV (ARMv7). Android 13 Google APIs x86_64 rejected the APK because that image does not advertise an ARM ABI. Native ARM64 AOSP CI is pending. | Run the application and exercise link/QR import and traffic on an ARM device. |
| Anywhere 2.6 (419), source revision `8b1ec05` | On macOS, the release source’s Sudoku parser accepted a URI generated by the current Connect Hub exporter. Verified the host, port, AES-128-GCM, table mode and synthetic key. The full Xcode simulator build was blocked by the unavailable AnywhereRules package and the asset catalog missing from the public checkout. [Parser CI](https://github.com/sanderstripa/connect-hub/actions/runs/47050535106/job/144061061603) | App Store release import, QR and live traffic on iOS. |
| Shadowrocket (iOS), CMFA (Android) | Device-side verification pending. | Link or YAML import as applicable, QR scan and live traffic. |

### Build and test details

- Go 1.27.4 and Node 26.14.0 on Debian 13 (Linux amd64). Frontend production build passed. Nine focused frontend tests passed using the existing unit and component projects after excluding the Storybook plugin from a temporary local config. The sandbox rejects Storybook’s network-interface enumeration.
- `hub/build-nginx.py` now reads static OpenSSL linker dependencies via pkg-config when available. The Debian 13 package rebuilt successfully after adding the required compression libraries and redistribution notices.
- `CONNECT_HUB_MANAGED_HTTPS_TEST=1 XUI_BIN_FOLDER="$PWD/dist/connect-hub/bin" go test -count=1 -v ./internal/sudoku -run TestManagedHTTPSRealCore` passed against the built binaries.
- A user-space relay introduced a 25 ms delay per forwarded chunk and intentionally closed established streams. The upstream WAN relay added 100 ms one-way delay and ±20 ms jitter. Its intermittent extra delays model retransmission latency. This sandbox denies the netlink socket needed for Linux packet-loss emulation, which was run on hosted Ubuntu instead. The upstream idle heap probe intermittently exceeded its 8192 B threshold while counting process-wide allocations and leaving test pipes open. In a separate fixture with the same traffic and threshold, writers were joined, sockets closed during cleanup, and an additional GC cleared unused pool entries before measurement. All 20 runs passed, measuring 1641–2463 B per idle connection.

- The normal Linux smoke suite passed its transport and key-management assertions, then stopped at the inbound traffic-counter assertion. A separate local socket probe failed at `socket(AF_UNIX)` with EPERM. The same sandbox denies the Unix state socket used to scrape native core counters, so CI must run the full suite with Unix sockets available. Hosted Linux CI run 524 did so and confirmed real traffic counters, SQLite backup, restored inbounds, key preservation and revocation after panel restart.

### External client and network run

1. Provision an isolated panel using the draft PR build and a separate test HTTP and UDP echo destination. Create a test inbound with the panel's recommended settings and two synthetic keys. Save the native link and the signed YAML from the panel's key drawer and display both QR codes.
2. On each desktop or mobile app, import the link or YAML according to the supported format. Scan its QR when the app has a scanner. Confirm that the test destination receives the expected traffic through the isolated Sudoku core. Record each result by app version, platform, import format, selected transport, table mode and AEAD.
3. Restart the isolated core with the connection active. Verify that a new request works with the same profile. Revoke one test key and verify that it fails while the second one continues to work.
4. Repeat on an authorized client connected directly to a Russian fixed or mobile ISP. Record ISP, access type, timestamp, connect time, transfers and reconnect results. Use the same test endpoint and client profile from a separate network for comparison. Record local WAN simulation and Linux network namespace results separately from ISP results.

## 3. Third-party clients

The audit inventory (3.1–3.5, 🟡) identified the candidates. Linux runtime evidence is in the matrix above. The existing regular Sudoku editor already has a recommended preset, custom table rotation and an external controller field. The signed Clash YAML is usable as-is in the tested mihomo build. No duplicate preset, YAML export, table editor or controller setting is needed. Hiddify CLI accepted the shape of the native JSON but could not start in this sandbox. Broader compatibility, per-client handshake metadata and external dashboard integration remain unverified. No new experiment was enabled. Status for 3.6: 🟡.

## 4. Xray selection and geodata

The published 1.1.1 Linux archive was downloaded and matched its release checksum. In an isolated install, switching its core and geodata to the verified Xray 26.11.9 assets and updating the panel reverted Xray to 26.10.21 and changed both geodata digests. The fix in `hub/install.sh` preserves active regular Xray and geodata files during update. The same test then retained 26.11.9 and all three hashes. `hub/smoke.py` now checks the active executable version and all three byte digests across panel update. Two subsequent real panel launches kept Xray running at 26.11.9, retained a non-default Xray template, and preserved the three hashes. A hosted systemd test remains pending. Status: 🟡.

## 5. Parameter paths

| Item | Current evidence | Status |
| --- | --- | --- |
| 5.1 | Imported Sudoku registry. A panel-wide registry is still incomplete. | 🟡 |
| 5.2–5.8 | Live browser CRUD and API validation covered Sudoku fields. On both databases, non-default AEAD, table, custom table and padding survived two starts after upgrade, were exported unchanged and carried real traffic. Go tests passed for subscription ordering and node defaults, DNS tunnel profile round trip, client plan revisions and the geodata location. Network interface validation was blocked by the netlink restriction. Other settings, ranges and upgrade paths remain open. | 🟡 |
| 5.9 | Runtime evidence is recorded in this tracker. A field-by-field end-to-end matrix for every approved parameter is still missing. | 🟡 |

## 6. Duplicate settings

| Item | Current evidence | Status |
| --- | --- | --- |
| 6.1 | Reviewed settings write sites. Each of the 192 literal fields passed to `updateSetting` is written in one settings component. Dynamic fields and other surfaces need further review. | 🟡 |
| 6.2 | LDAP and External Traffic are under General. MCP is under Security and API documentation is separately linked under Settings. Source inspection confirms one editor per named setting. Full function-level checks remain open. | 🟡 |
| 6.3–6.5 | Reviewed Network, Xray, Security and Notifications organization. The inventory and runtime coverage do not establish that all duplicates are resolved. | 🟡 |

## 7. Navigation

| Item | Current evidence | Status |
| --- | --- | --- |
| 7.1–7.4 | Groups is under Network. Logs, Assistant and Appearance are under Settings. Existing browser acceptance passed in RU/EN, both themes, and six widths. The global theme control is present in the header. | ✅ |
| 7.5–7.8 | Browser acceptance covered network pages, route back/forward, mobile drawer, Xray pages, settings, and Dashboard maintenance dialogs. Full access-control matrix remains open. | 🟡 |

## 8. Security and dependencies

| Item | Current evidence | Status |
| --- | --- | --- |
| 8.1 | `govulncheck` found a reachable [GO-2026-6278](https://pkg.go.dev/vuln/GO-2026-6278) in gorilla/websocket v1.5.3. Upgraded to the advisory's fixed version in `go.mod` and `go.sum`. Rescan reported zero reachable findings and one finding in a required module without a reported call path. | ✅ |
| 8.2 | Ran OSV Scanner locally against all 768 lockfile entries using a downloaded public advisory database. Updated the two affected development dependencies, glob to 14.0.7 and ws to 8.23.1. The offline rescan found no affected entries. | ✅ |
| 8.3–8.7 | Real login, session-cookie separation, CSRF, Sudoku credential-scoped exports and revocation, release and sidecar checksum verification, and wrong-checksum rejection were exercised. WebSocket, MCP, Discord and panel service regression packages passed. The controller package was blocked by network-interface enumeration. Full coverage of tokens, permissions, controllers, secrets, logging and installer security remains open. | 🟡 |
| 8.8 | This tracker records the confirmed fix and retest. The remaining security verification is pending. | 🟡 |

## 9. Upgrade from 1.1.1

| Item | Current evidence | Status |
| --- | --- | --- |
| 9.1–9.2 | Downloaded the published Linux v1.1.1 package and verified its SHA-256 against the published manifest. Initialized isolated SQLite and PostgreSQL 19 databases with the actual 1.1.1 panel. | ✅ |
| 9.3 | SQLite installed through the managed installer, updated to a distinct development build, started twice, matched every test inbound snapshot, and retained a SQLite backup. Final 1.1.2 remains pending. | 🟡 |
| 9.4 | PostgreSQL was bound only to loopback with Unix sockets disabled in the sandbox. 1.1.1 created test rows, the updated panel started twice, and the snapshots matched. No unintended SQLite data file appeared. PostgreSQL 17.12 also passed with a real PGDMP archive from the published panel and pg_restore into the disposable database. The post-restore candidate returned the original records. The application accepted a keyword-style DSN for normal connections, but backup rejected it. The successful test uses the documented PostgreSQL URL. | 🟡 |
| 9.5 | A wrong package checksum was rejected before switching the active revision. The original process then booted and read the unchanged fixtures. On SQLite and PostgreSQL, a TERM injected immediately after the link switched restored the old revision and its data, and retrying the update worked. Added signal handling to `hub/install.sh` and the regression to `hub/upgrade-1.1.1-smoke.py`. Interruption during schema changes and the same test under systemd remain open. | 🟡 |
| 9.6 | The real published release was the source for both runs. The target was a development build, so 1.1.1 → final 1.1.2 is still open. | 🟡 |

## 10. Data preservation

| Item | Current evidence | Status |
| --- | --- | --- |
| 10.1–10.3 | Two independent Sudoku inbounds and three synthetic device keys were created by 1.1.1 on each database. Settings, IDs, key and revocation data matched after two candidate starts. Existing connections forwarded TCP and UDP and the revoked key was still denied. The versioned test is `hub/upgrade-1.1.1-smoke.py`. Other protocols, certificates, subscriptions and tokens require additional runs. | 🟡 |
| 10.4 | The installed Xray version, active geodata and selected template survived the direct installer update and two panel launches. | ✅ |
| 10.5–10.6 | Original credentials authenticated after update. Other settings, traffic history, expiration, theme preferences and Labs data have not been compared across the complete upgrade matrix. | 🟡 |

## 11–14. Installation, interface, Labs and release

| Item | Current evidence | Status |
| --- | --- | --- |
| 11 | Built and checksum-verified a Linux development archive. Disposable no-service install, repeated fresh install refusal, wrong-checksum refusal, package update and panel restart were exercised. Hosted systemd, reboot, opt-in BBR and swap require hosted CI. | 🟡 |
| 12 | Existing Playwright browser suite passed in Chromium 158, including Overview, Connections, settings and both themes, six viewport widths and RU/EN. Added a scroll shield for the desktop header. On the changed build, targeted browser checks passed with header position and top-layer hit testing at 1440 and 390 px in both themes. The first round hit a timeout closing a Dashboard modal. A clean rerun passed both complete browser suites, including the new Labs and scroll cases. Full device coverage remains open. | 🟡 |
| 13 | MIST remains a server-reported unavailable experiment. The existing Hub page is now reachable from Settings as Connect Labs and retains its saved route. Targeted Chromium verified the desktop and mobile entry and both experiments' disabled defaults. Runtime enabling and upgrade preservation remain open. | 🟡 |
| 14 | Production frontend and backend built, Debian package built, and [draft PR #55](https://github.com/sanderstripa/connect-hub/pull/55) started CI. Release-blocking scenarios listed above still need confirmation. No 1.1.2 tag or stable release has been created. | 🟡 |

### Regression evidence

- The baseline full frontend run recorded 2,349 passing tests and three failures. Both locale-key failures were addressed by retaining the existing translation key, and the form test passed when rerun without the concurrent build workload. All 20 tests in the two affected files then passed on the updated lockfile.
- The Discord heartbeat test used a 10 ms interval while flooding traffic, which could miss its test ACK under runner contention. The revised 100 ms interval still overlaps scheduled and requested heartbeat writes, and five runs with the Go race detector passed.
- Linux CI run 523 passed the frontend, Windows installer, container and hosted script jobs. Its shuffled Go step exposed cross-test interference at seed 1796250885301101202. The silent-node test fixture now drains its background reset before closing the database. The original failures reproduced locally, and three runs on the same seed passed with the fix. The local Go suite also encountered host-only CPU/route metrics restrictions. Full Linux, installer and production browser gates are tracked in the draft pull request.
