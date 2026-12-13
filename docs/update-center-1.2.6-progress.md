# Connect Hub 1.2.6 — candidate validation

This branch is a candidate, not a published release.

## Changes
- Shared Update Center: dashboard action and version indicators, existing About entry, panel/Xray/GeoFiles/GeoData controls, core catalogs, security and system inventory.
- Server-side asynchronous Xray and GeoFiles operations with persisted state; backup/restore on a failed restart and shared maintenance lock.
- Native Sudoku/MTG update worker: trusted release repository, SHA-256 digest from GitHub release metadata, bounded archive and exact binary extraction, ELF architecture, candidate compatibility checks, preservation of previous binary and configuration, service/listener health check, rollback. The original Sudoku release is information only.
- Preserve independently installed core overrides through panel updates; native panel updater selects amd64 or arm64.
- Native APT worker: trusted package planning, held/ phased policy, simulation, no removals, preserved conffiles, downloaded packages before installation, security/Fail2ban filters, explicit reboot and post-boot service checks. System rollback is not promised.
- acme.sh remains pinned and panel-managed; isolated account/config/certificates are untouched.
- GeoFiles display source, known installed/release versions and successful-update time. Legacy files without evidence show unknown rather than fabricated metadata.
- Preserve GPL/NOTICE, upstream metadata and migration.
- CI candidate builds for amd64, arm64 and Windows, Debian/Ubuntu APT matrix, and upgrade from exactly the published 1.2.5.

## Release gates
Local checks: frontend typecheck, lint, production build, focused UI tests; targeted Go updater/controller tests and Python worker safety tests. The full controller suite cannot pass the existing netlink test in this sandbox due to denied network-interface enumeration. No real VPS has been modified.

Before publication, run hosted CI and review native updater/rollback, OS/architecture matrix, visual behavior, Windows installer and upgrade; prove compatibility of candidate Sudoku builds with the native-listen and access-control protocol. Do not tag or publish if any required gate is failing or unverified.
