# Update Center 1.2.6 — implementation checkpoint (not a release)

Base: Connect Hub 1.2.5, revision 08e3a35889f01552148de8ca46414b269269689c.

## Implemented in this checkpoint
- Dashboard Updates action; shared modal opened by the dashboard version indicators and About.
- Existing panel, Xray, GeoFiles and GeoData workflows rendered within the shared modal.
- Xray release metadata without breaking the legacy string-array API; selection of stable and preview releases.
- Sudoku compatible release list moved into the shared dialog (read-only).
- Read-only host inventory of OS/kernel/architecture/reboot marker and bundled MTG/nginx, isolated acme.sh and Fail2ban installation.
- Panel updater's archive architecture determined from uname, not hardcoded.
- No actual system upgrades or changes to a live server.

## Dependency audit
Source: hub/dependencies.json, hub/package.py, hub/install.sh.
- Xray: bundled but independently updated; existing installer preserves its binary and standard GeoFiles.
- Sudoku: built from pinned upstream source and local patches; compatible release metadata alone does not prove binary compatibility.
- MTG: mtg-multi is the bundled native sidecar. An updater must preserve its managed configurations and service lifecycle.
- nginx: pinned source, custom built with panel-specific packaging; keep panel-managed unless a tested compatible artifact is established.
- DB-IP city and ASN datasets: separately pinned, distinct from Xray GeoFiles; require dataset-specific validation and license retention.
- acme.sh: isolated under managed prefix, certificates and accounts must be preserved.
- Fail2ban and distro packages: use trusted APT policy, never install an arbitrary upstream replacement.
- Upstream ancestry is recorded in hub/upstream.json, BUILD.json, NOTICE and docs/upstream-3.11.0.md; retain these. Existing managed update script targets Connect Hub releases.

## Unfinished release gates
- Independent verified Sudoku and MTG installation/rollback, real versions and compatibility metadata.
- GeoFile per-file update status/last successful source version and full GeoData status integration.
- APT package/security checks and privileged, restricted transactional installation; Fail2ban and acme.sh update paths; explicit reboot and post-reboot checks.
- Shared durable operation registry, conflict locking across all updater paths/maintenance, server-side recovery and full update count.
- OS matrix, browser viewport/theme and native upgrade/rollback integration tests, server packages, Windows installer, checksums and public installation smoke.
- Release version intentionally remains 1.2.5 until these gates pass. Do not tag or publish this checkpoint as 1.2.6.
