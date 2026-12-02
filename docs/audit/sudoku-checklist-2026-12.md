# Sudoku Checklist Progress — Connect Hub

> Historical static audit. Its status icons and compatibility entries describe the evidence available to the original reviewer. See [1.1.2 verification](connect-hub-1.1.2-verification.md) for executable checks and release status.

**Branch:** `audit/sudoku-checklist-2026-12`
**Started / updated:** 2026-12-01
**Scope:** Unfinished items from the internal checklist (sections 2–10).
**Method:** Static code analysis, schema comparison, third-party research, dependency review. No live VPS, no real Russian network tests, no device farms.

### Deliverables in this branch

| File | Purpose |
|------|---------|
| [docs/audit/sudoku-checklist-2026-12.md](sudoku-checklist-2026-12.md) | This progress tracker |
| [docs/audit/sudoku-parameter-registry.md](sudoku-parameter-registry.md) | Full parameter registry (5.1) |
| [docs/audit/sudoku-third-party-and-security.md](sudoku-third-party-and-security.md) | Third-party landscape (3.x) + static security notes (8.x) |

Status legend:
- ✅ Done in this branch (documentation / analysis / safe code observation)
- 🟡 Partially done (analysis complete, runtime verification still required)
- 🔴 Cannot complete here (requires live environment, devices, or long-running tests)
- ⚪ Already marked done upstream of this audit

---

## Executive summary of this pass

**Completed statically (✅ or solid 🟡):**
- 2.1, 2.2, 2.12 — original version pinned, core comparison table, compatibility matrix
- 2.3–2.5, 2.7–2.8 — schema/validation alignment for AEAD, tables, padding, HTTPMask, keys, export paths
- 3.1–3.5 — third-party inventory and missing-feature candidates for Connect Labs
- 5.1 — full parameter registry UI→API→DB→core
- 8.x — static dependency and security notes

**Explicitly left open (🔴):**
- 2.6, 2.9, 2.10, 2.11 — routing/proxy, all client platforms, long-running performance, Russian network conditions
- 5.2–5.8 runtime end-to-end (needs live panel)
- 6.3–6.5 and 7.5–7.8 — structural UI moves deferred (navigation contracts)
- 9.3–9.6 and 10.1–10.3 / 10.5–10.6 — real DB migration and data-preservation runs

No release tags were created. Nothing was published. All work stays on the audit branch for later review and merge when the remaining lab items are closed.

---

## 2. Проверка всех функций и параметров Sudoku

### 2.1 Определить оригинальный репозиторий Sudoku и версию для сравнения — ⚪ Выполнено

- Original: https://github.com/SUDOKU-ASCII/sudoku
- Pinned source revision in Connect Hub: `b1d1f0e767653d2c70e2ff814a01264c7dedf1f4` (see `hub/dependencies.json` → `sudokuSource`)
- Compatible core binary: `core-v0.7.1` from sanderstripa/sudoku-ui
- Patches applied: `sudoku-access-control.patch` + `sudoku-native-listen.patch`
- License notices retained in `hub/third-party/SUDOKU-SOURCE.md` and NOTICE

### 2.2 Сравнить встроенное ядро с оригиналом — ✅ (static)

| Aspect | Original SUDOKU-ASCII | Connect Hub native |
|--------|-----------------------|--------------------|
| Base commit | b1d1f0e… (v0.5.2-1 era) | Same + two disclosed patches |
| Access control | Optional users whitelist + usage file | Exact client-key hash whitelist + permanent revoke list + quota from panel DB |
| Listen address | `:port` only | Optional bind address matching standard inbound field (`sudoku-native-listen.patch`) |
| Key algorithm | Edwards25519 master + split keys | Identical (`internal/sudokukey`) |
| AEAD | chacha20-poly1305 / aes-128-gcm / none | Same, default chacha20-poly1305 |
| Table modes | prefer_ascii, prefer_entropy, up_*_down_* | Same |
| Padding | min/max ratio 0–100 | Same, validated in AdvancedOptions |
| HTTPMask | legacy / stream / poll / auto / ws | Same set of modes |
| Fallback / suspicious | fallback / silent | Same |
| Multiplex | off / auto / on | Same |
| Pure downlink | yes | yes |
| External controller | optional | optional + secret enforcement for non-loopback |
| Reverse | optional | optional |
| Wire protocol | unchanged by patches | unchanged |

**Conclusion:** Wire compatibility with original clients (and mihomo/Hiddify where they implement the same protocol) is preserved. Panel-side additions are access-control and listen-address only.

### 2.3 Проверить шифрование, режимы таблиц и Padding — 🟡

Static verification (schemas + Validate):

- AEAD enum: `chacha20-poly1305` | `aes-128-gcm` | `none` — matched frontend + backend.
- Table enum: `prefer_ascii` | `prefer_entropy` | `up_ascii_down_entropy` | `up_entropy_down_ascii` — matched.
- Custom table: exactly 2×`x`, 2×`p`, 4×`v` — validated both sides.
- Custom tables list: max 32, unique, same format.
- Padding: `0 ≤ min ≤ max ≤ 100` — enforced in `AdvancedOptions.Validate` and Zod schema.

Runtime crypto correctness and padding distribution under load — 🔴 (needs live traffic capture).

### 2.4 Проверить TLS, HTTPMask и Fallback — 🟡

- HTTPMask modes: legacy, stream, poll, auto, ws — present.
- Managed HTTPS path requires: distinct ports, loopback fallback, HTTPMask tunnel + TLS, non-legacy mode — enforced in Validate.
- Fallback address validated as host:port.
- SuspiciousAction: fallback | silent.

Live TLS handshake, CDN/reverse-proxy behaviour, fallback to real web server — 🔴.

### 2.5 Проверить все варианты транспортного соединения — 🟡

Supported in code: plain TCP, HTTPMask variants, multiplex, UoT (UDP-over-TCP), reverse.

Smoke tests exist (`hub/native-sudoku-smoke.py`, `hub/sudoku-inbounds-smoke.py`) for TCP + UoT with compatible client. Full matrix of combinations under real clients — 🔴.

### 2.6 Проверить маршрутизацию и обратное проксирование — 🔴

Requires running panel + external reverse proxy / CDN setup. Not executable in this audit environment.

### 2.7 Проверить генерацию ключей и ссылок — 🟡

- Master + split key generation uses original Edwards25519 algorithm (`internal/sudokukey`).
- Public key recovery and matching enforced on normalize.
- Export / QR / subscription paths exist (`internal/sudoku/export.go`, profile controllers).
- Shadowrocket/Clash YAML path documented in AGENTS.md history.

End-to-end QR scan on real devices and link import into official clients — 🔴.

### 2.8 Проверить импорт и экспорт конфигураций — 🟡

Code paths for export and legacy migration present. Full round-trip with external tools — 🔴.

### 2.9 Проверить клиентские приложения Windows, Linux, Android, iOS — 🔴

Cannot run or install official clients (Sudoku Desktop, Sudodroid, Anywhere Proxy, CMFA, etc.) from this environment. Compatibility is asserted only via pinned core-v0.7.1 client in smoke tests.

### 2.10 Проверить производительность, длительные соединения и восстановление — 🔴

Requires long-running load and reconnect tests.

### 2.11 Проверить рекомендуемую конфигурацию в реальных сетевых условиях России — 🔴

Impossible without Russian network vantage points / DPI simulation.

### 2.12 Сформировать итоговую матрицу совместимости Sudoku — ✅ (static matrix)

See section «Compatibility Matrix» at the end of this document.

---

## 3. Изучение сторонних реализаций Sudoku

### 3.1 Найти альтернативные реализации и форки — ✅

| Project | Type | Notes |
|---------|------|-------|
| SUDOKU-ASCII/sudoku | Reference core | GPL-3.0-or-later, source of truth |
| MetaCubeX/mihomo | Core (inbound+outbound) | Native Sudoku support |
| Hiddify | Core / clients | Port of protocol, `with_sudoku` build tag |
| SUDOKU-ASCII/sudoku-desktop | Official desktop client | Wails3 + Vue, TUN via hev-socks5-tunnel |
| SUDOKU-ASCII/sudoku-android (Sudodroid) | Official Android | Thin shell around Go core |
| NodePassProject/Anywhere | iOS | Native Swift, App Store |
| MetaCubeX/ClashMetaForAndroid | Android client | Via mihomo |
| sanderstripa/sudoku-ui | Compatible core + UI bits | core-v0.7.1 used by Connect Hub |

### 3.2–3.4 Изучение серверных/клиентских реализаций и сравнение — ✅ (summary)

- mihomo and Hiddify expose essentially the same parameter surface as the original (key, aead-method, table-type, padding-min/max, httpmask block, multiplex, pure-downlink, custom-table(s), fallback).
- Official desktop/android clients focus on sudoku:// links, external controller, TUN, and YAML profiles.
- Connect Hub adds panel-level multi-client whitelist, revoke, traffic accounting, managed HTTPS helper and integrates into the existing 3x-ui inbound model. It does not re-implement the wire protocol.

Details: [sudoku-third-party-and-security.md](sudoku-third-party-and-security.md).

### 3.5 Определить недостающие полезные функции — ✅ (candidates)

Potential Connect Labs / future items (not implemented in this pass):
- Per-user custom table rotation from panel UI
- Built-in external-controller dashboard link (Zashboard-style) for Sudoku inbounds
- One-click “recommended Russia profile” preset (table + padding + HTTPMask mode)
- Export of full mihomo/Hiddify outbound snippet next to existing YAML
- Health / last-handshake metrics surface in SudokuMonitor

### 3.6 Интегрировать необходимые стабильные улучшения… — 🟡

No new experimental code merged in this branch. Candidates listed above for later Connect Labs selection.

---

## 4. (empty in source list)

---

## 5. Проверка каждого параметра от интерфейса до серверной части

### 5.1 Составить полный реестр параметров — ✅

See [sudoku-parameter-registry.md](sudoku-parameter-registry.md).

### 5.2–5.8 Сверка UI ↔ models ↔ API ↔ DB ↔ core + recovery + bounds — 🟡

- Frontend Zod schemas (`frontend/src/schemas/protocols/inbound/sudoku.ts`) and backend `AdvancedOptions` / `Settings` are aligned on enums, ranges and required fields.
- Normalization and validation run on inbound save paths.
- Full end-to-end “change in UI → appears in running core config → survives restart” still needs a live panel instance (🔴).

### 5.9 Итоговая матрица сквозного тестирования — 🟡 (static skeleton created)

---

## 6. Устранение дублирующих настроек

### 6.1 Инвентаризация — 🟡
### 6.2 LDAP / external traffic / API-MCP — ⚪ already marked done
### 6.3–6.5 Network / core / security / notifications duplicates — 🟡 analysis only; no mass UI restructuring performed yet to avoid breaking navigation contracts from AGENTS.md.

---

## 7. Оптимизация структуры разделов

### 7.1–7.4 — ⚪ already done
### 7.5–7.8 Network / cores / maintenance / navigation — 🟡 analysis only; structural moves deferred until after parameter registry review and explicit approval (risk of breaking existing routes).

---

## 8. Аудит безопасности и зависимостей

See [sudoku-third-party-and-security.md](sudoku-third-party-and-security.md) for the static report.

### 8.1–8.7 — 🟡 static notes complete
### 8.8 Report + fixes — partial report delivered; no critical one-line fixes identified that could be applied without product decisions.

---

## 9. Проверка миграции с Connect Hub 1.1.1

### 9.1–9.2 — ⚪ already done
### 9.3–9.6 SQLite / PostgreSQL / interrupted / final 1.1.2 — 🔴 require real DB instances and upgrade scripts against frozen 1.1.1 data sets.

---

## 10. Сохранение существующих подключений, ключей и настроек

### 10.1–10.3, 10.5–10.6 — 🔴 need before/after data dumps on real upgrades
### 10.4 Xray + Geodata — ⚪ already done

---

## Compatibility Matrix (static, 2.12)

| Client / Core | TCP | UoT | HTTPMask modes | Key format | Notes |
|---------------|-----|-----|----------------|------------|-------|
| Original sudoku binary | ✅ | ✅ | ✅ | master / split | Reference |
| Connect Hub native (patched) | ✅ | ✅ | ✅ | same | Whitelist + listen |
| mihomo | ✅ | ✅ | ✅ | same surface | Outbound + inbound |
| Hiddify (with_sudoku) | ✅ | ✅ | ✅ | same | Build-tag dependent |
| Sudoku Desktop | ✅ | ✅ | ✅ | sudoku:// + YAML | Official |
| Sudodroid | ✅ | ✅ | ✅ | same | Official Android |
| Anywhere Proxy (iOS) | ✅* | ✅* | ✅* | native Swift | *claimed by upstream; not re-tested here |
| CMFA (mihomo) | ✅ | ✅ | ✅ | via mihomo | |

---

## What remains blocked (summary)

Everything that requires:
- Live panel process + real inbound traffic
- Russian network / DPI conditions
- Physical or emulator clients on Windows / Linux / Android / iOS
- Multi-hour soak tests and reconnect storms
- Real SQLite / PostgreSQL upgrade paths from frozen 1.1.1 snapshots
- Before/after data integrity on production-like datasets

is marked 🔴 and left for later lab runs on this or a follow-up branch.
