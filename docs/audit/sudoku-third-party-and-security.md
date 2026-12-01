# Sudoku Third-Party Landscape & Static Security Notes

**Checklist sections 3 and 8 (partial)**

---

## 3. Third-party implementations

### Reference core
- **SUDOKU-ASCII/sudoku** — original protocol, GPL-3.0-or-later, currently in slow maintenance mode after v0.5.2-1.
- Key features: 4×4 Sudoku mapping, AEAD, HTTPMask (legacy/stream/poll/auto/ws), multiplex, UoT, reverse, external controller, optional user whitelist + usage tracking.

### Cores with native support
| Project | Status | Notes |
|---------|--------|-------|
| MetaCubeX/mihomo | Production | Full inbound + outbound; parameter surface matches original |
| Hiddify | Production (tagged build) | `with_sudoku` build tag required; same protocol family |
| Connect Hub native | Production (panel) | Original source + access-control + listen-address patches |

### Official / first-party clients
| Project | Platform | Notes |
|---------|----------|-------|
| sudoku-desktop | Win / macOS / Linux | Wails3, TUN via hev-socks5-tunnel, external controller, sudoku:// |
| sudoku-android (Sudodroid) | Android | Thin shell around Go core, Quick Settings tile, import/export |
| Anywhere Proxy | iOS | Native Swift, App Store; claimed better performance than mihomo-based |

### Other clients
- Clash Meta for Android (via mihomo)
- Any mihomo / Hiddify based client that exposes type: sudoku

### Architecture comparison (short)

| Dimension | Original / mihomo / Hiddify | Connect Hub panel integration |
|-----------|-----------------------------|-------------------------------|
| Wire protocol | Identical | Identical (patches do not change wire) |
| Multi-client | Optional users file or single key | Full panel client list + hash whitelist + revoke |
| Traffic / quota | Optional usage file | Ordinary 3x-ui client traffic + expiry |
| Config model | JSON files / Clash YAML | Inbound.settings JSON in SQLite/Postgres |
| Listen bind | Port only (original) | Full listen address field |
| Managed HTTPS helper | Manual | Optional panel-driven constraint set |
| UI surface | CLI / external dashboards | Native inbound form + advanced options |

### Missing / useful features for future Connect Labs (3.5–3.6)
1. Preset “recommended” profile (table + padding + HTTPMask) aimed at restrictive networks.
2. Direct “copy mihomo outbound” / “copy Hiddify outbound” next to existing YAML/Shadowrocket export.
3. Per-client last-handshake / bytes counters fed from core status if the control socket can expose them safely.
4. Optional rotation of customTables from the panel without full inbound restart (requires core support).
5. Link to external controller UI (Zashboard / MetaCubeXD style) when controller is enabled.

No experimental features were merged into the main code path in this audit branch.

---

## 8. Static security & dependency notes

### 8.1 Go dependencies (high-level)

From `go.mod` (module `github.com/mhsanaei/3x-ui/v3`, Go 1.27.4):

Notable direct deps:
- `filippo.io/edwards25519` — key math (good)
- `github.com/gin-gonic/gin` + sessions — panel HTTP
- `github.com/jackc/pgx/v5`, `github.com/mattn/go-sqlite3`, GORM — DB
- `github.com/xtls/xray-core` — Xray integration
- `github.com/go-ldap/ldap/v3` — LDAP (already isolated per earlier work)
- `github.com/modelcontextprotocol/go-sdk` — MCP
- `golang.org/x/crypto`, `refraction-networking/utls`, quic-go family

**Actions recommended (not auto-applied):**
- Keep Dependabot PRs for gin, pgx, sqlite3, compress, etc. under review.
- Periodically run `govulncheck ./...` on the release tag.
- Confirm that the pinned Sudoku source + patches still build cleanly against the current Go toolchain when core-v0.7.x is refreshed.

### 8.2 JavaScript / TypeScript

Frontend uses modern React stack (Ant Design, TanStack Query, Zod, i18next, etc.).  
Recommendation: keep `npm audit` / Dependabot npm PRs in the normal release cadence. No Sudoku-specific vulnerable surface beyond ordinary web panel risks.

### 8.3 Authorization, sessions, API tokens

- Sudoku does not introduce a separate auth plane; it uses the existing panel session / CSRF / API token model.
- External controller secret is enforced (≥16 chars) when the controller address is non-loopback.
- Core control sockets / stats paths are local (Unix or loopback) by design in the access-control patch.

### 8.4–8.5 Network requests, remote nodes, key storage

- Client keys and master identity live inside the ordinary inbound.settings column → included in panel DB backups.
- Runtime configs under `CONNECT_HUB_INTEGRATIONS_DIR/native-sudoku` are disposable.
- No evidence of keys being written to world-readable locations in the integration code paths reviewed.

### 8.6 Installer / updates / downloadable components

- Sudoku core binary is checksum-pinned in `hub/dependencies.json`.
- Source + patches ship with the package; rebuild recipe is documented.
- Web update path is restricted to verified Connect Hub releases (per README / AGENTS).

### 8.7 Known residual risks (static)

- AEAD=`none` is still selectable (documented as discouraged). Consider a stronger UI warning or admin-only flag.
- Fallback to an open web server is powerful; misconfiguration can expose the fallback target. Validation already requires a concrete host:port.
- Long-lived multiplex sessions + HTTPMask through untrusted CDNs inherit the usual CDN trust model.

### 8.8 Report status

This file + the main checklist progress document constitute the static portion of the security report.  
No critical vulnerability was identified in the Sudoku integration code that could be fixed purely by a one-line patch without further product decisions. Runtime and dependency-scanning results should be attached from CI / govulncheck on the next release candidate.

---

## Migration & data preservation (9–10) — status

Items 9.3–9.6 and 10.1–10.3 / 10.5–10.6 remain **blocked** on real database snapshots and upgrade dry-runs.  
Existing smoke scripts (`hub/public-upgrade-*.py`, container smoke, etc.) cover parts of the upgrade path but not the full frozen 1.1.1 → final matrix requested in the checklist.
