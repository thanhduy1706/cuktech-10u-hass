# Changelog

## 1.0.0 — stable

- First stable community release; not a vendor-official integration or HACS default-catalog listing. Historical prerelease tags remain unchanged.
- Added native configuration-category Screen timeout selector, including source-backed Always on (SIID 2, PIID 6, value 4), with freshness-aware authoritative readback.
- Preserved the existing USB-A low-current entity and command marker; reject invalid non-boolean requests and malformed readback. Four-hour behavior remains unverified and is not advertised as implemented.
- Documented temperature and exact “ADC Assistant” protocol evidence gaps without fabricated entities, protocol flags or hardware writes.
- Added nine offline regression tests (77 total) against pinned HA 2026.11.3; retained resource cleanup, stale-command expiry, energy persistence and native scene mappings.
- Included redacted desktop/mobile companion-dashboard screenshots with explicit separation from the packaged native integration.

- Reworked the English README with the actual entity inventory, Bluetooth requirements, manual/HACS custom-repository setup, supported local token import, updates, troubleshooting and FAQ.
- Recorded the maintainer's report of successful hardware operation separately from reproducible software coverage.
- Added contribution, security and issue-reporting guidance; preserved upstream attribution and licensing notice.
- Updated the pinned checkout action to its Node.js 24-based v5.0.0 release and made legitimate token-import source explicit in ignore rules.
- Preserved upstream attribution and unspecified-license notice; no relicensing. No production deployment, restart or physical settings validation was performed for this release.

## 0.1.1 — experimental prerelease

Published as `v0.1.1-experimental`. First clean public export of this fork, preserving the reviewed implementation with release version/documentation URLs updated in the manifest. Includes English charging scenes, freshness-aware telemetry and controls, restored cumulative energy, local token import and the 68-test pinned HA suite. See [PUBLICATION.md](PUBLICATION.md) for exact provenance.
