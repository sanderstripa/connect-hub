# Sudoku Parameter Registry

**Source of truth for checklist item 5.1**  
Generated from frontend Zod schemas, backend Settings/AdvancedOptions, and original protocol surface.

Legend:
- **UI** — exposed in inbound form / advanced panel
- **API** — accepted by panel API / normalize path
- **DB** — persisted in inbound.settings JSON
- **Core** — written into runtime Sudoku config for the child process

---

## Identity & clients

| Parameter | Type / values | Default | UI | API | DB | Core | Notes |
|-----------|---------------|---------|----|-----|----|------|-------|
| masterKey | hex scalar (32 B) | generated | no (hidden) | yes | yes | key material | Server identity; never rotated on re-save |
| publicKey | hex point | derived | no | yes | yes | derived | Must match masterKey |
| clients[].id | UUID | new UUID | yes | yes | yes | — | Panel client id |
| clients[].email | string | — | yes | yes | yes | label/alias | |
| clients[].enable | bool | true | yes | yes | yes | whitelist | Disabled → rejected |
| clients[].sudokuKey | hex 64 B split | generated | yes (export) | yes | yes | whitelist hash | Split key matching publicKey |
| clients[] limits / expiry / traffic | standard 3x-ui fields | — | yes | yes | yes | via access layer | |
| revokedKeyHashes[] | string[] | [] | internal | yes | yes | permanent deny | |

## Protocol base

| Parameter | Type / values | Default | UI | API | DB | Core | Notes |
|-----------|---------------|---------|----|-----|----|------|-------|
| aead | chacha20-poly1305 \| aes-128-gcm \| none | chacha20-poly1305 | yes | yes | yes | aead | none discouraged |
| table | prefer_ascii \| prefer_entropy \| up_ascii_down_entropy \| up_entropy_down_ascii | prefer_ascii | yes | yes | yes | table-type | |

## Advanced (AdvancedOptions)

| Parameter | Type / values | Default | UI | API | DB | Core | Notes |
|-----------|---------------|---------|----|-----|----|------|-------|
| name | string | "" | yes | yes | yes | — | Display only |
| paddingMin | int 0–100 | 0 | yes | yes | yes | padding-min | |
| paddingMax | int 0–100 ≥ min | 0 | yes | yes | yes | padding-max | |
| customTable | 8-char x/p/v | "" | yes | yes | yes | custom-table | 2x 2p 4v |
| customTables | string[] ≤32 | [] | yes | yes | yes | custom-tables | overrides single |
| pureDownlink | bool | false | yes | yes | yes | enable-pure-downlink | |
| multiplex | off \| auto \| on | off | yes | yes | yes | multiplex | |
| clientMultiplex | "" \| off \| auto \| on | "" | yes | yes | yes | export override | |
| suspiciousAction | fallback \| silent | fallback | yes | yes | yes | suspicious_action | |
| fallbackAddress | host:port | 127.0.0.1:1 | yes | yes | yes | fallback | |
| httpMaskEnabled | bool | false | yes | yes | yes | httpmask.disable = ! | |
| httpMaskMode | legacy \| stream \| poll \| auto \| ws | auto | yes | yes | yes | httpmask.mode | |
| clientHTTPMaskMode | "" or same enum | "" | yes | yes | yes | export override | |
| httpMaskTLS | bool | false | yes | yes | yes | httpmask.tls (client) | |
| httpMaskHost | string | "" | yes | yes | yes | httpmask.host | |
| httpMaskPath | path-safe string | "" | yes | yes | yes | path_root | |
| reverseListen | host:port or "" | "" | yes | yes | yes | reverse.listen | |
| externalController | host:port or "" | "" | yes | yes | yes | external_controller | |
| controllerSecret | string ≥16 if non-loopback | "" | yes | yes | yes | secret | |
| publicPort | 0–65535 | 0 | yes | yes | yes | managed public | 0 = use inbound port |
| managedHTTPS | bool | false | yes | yes | yes | helper | forces constraints |
| publicHost | string | "" | yes | yes | yes | export host | |
| clientPort | 1–65535 | 1080 | yes | yes | yes | local mixed | |
| yamlPort | 1–65535 | 7890 | yes | yes | yes | clash yaml | |
| downloadMbps / uploadMbps / monthlyGB | ≥0 | 0 | yes | yes | yes | limits | 0 = unlimited |
| userLimits[id] | same three fields | — | yes | yes | yes | per-device | |

## Inbound-level (standard 3x-ui)

| Parameter | Notes |
|-----------|-------|
| port | Main listen port; also used as default public port |
| listen | Bind address (enabled by native-listen patch) |
| protocol | must be "sudoku" |
| remark / tag / enable / sniffing / etc. | Ordinary inbound fields |

---

## Validation rules already enforced

- AEAD and table enums closed.
- Padding range and order.
- Custom table character counts.
- Fallback and controller endpoints parse as host:port.
- Managed HTTPS: distinct ports, loopback fallback, HTTPMask+TLS, non-legacy mode.
- Controller secret length when address is non-loopback.
- Client key must recover to the inbound public key; otherwise regenerated.
- Duplicate key hashes rejected; revoked hashes cannot be re-enabled.

## Gaps / future hardening (not bugs)

- Explicit UI warning when AEAD = none.
- Live “last successful handshake” metric per client (would need core status feed).
- One-click “Russia recommended” preset that fills a known-good combination of table + padding + HTTPMask mode.
