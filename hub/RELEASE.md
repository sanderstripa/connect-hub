# Connect Hub 1.2.9 — Sudoku Core Integration Update

- Sudoku Connect is built from the verified original Sudoku v0.5.2-2 revision 1c3dd09548992194842f394e0155d26ae1847576 with disclosed native listen and per-key access-control patches.
- Upstream UoT and HTTPMask optimizations are included without duplicate panel-level implementations.
- Updated new connection defaults: TCP, ChaCha20-Poly1305, padding 5–15, prefer_entropy, pure downlink, multiplex off, server HTTPMask auto / client WebSocket.
- Legacy HTTPMask remains selectable for existing clients and is labelled deprecated; existing saved configuration and keys are not rewritten.
- Desktop and web exports use actual saved HTTPMask, multiplex, table and downlink settings. Official short links do not encode custom padding; native JSON and YAML exports retain it.
- Bundled core source version is shown separately from independent releases; this integrated update is installed through the existing Connect Hub update center. The previous known 0.7.1 compatible override no longer masks the new bundled engine. Other independent overrides are preserved.
- Graceful core shutdown flushes active traffic counters and monthly quota before restart; the monitor reads the authenticated controller's actual version, traffic, memory, users and on-demand live logs.
- Native JSON clients can configure routing sources and reverse routes; formats without these capabilities are not given invented fields.
