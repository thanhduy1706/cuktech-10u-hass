# CUKTECH 10 Ultra — experimental Home Assistant integration

User-requested unofficial experimental fork of [archiveduser/cuktech-10u-hass](https://github.com/archiveduser/cuktech-10u-hass), by archiveduser and contributors, baseline `dc1e07219bef03bd8c128dfc0b6de903b190c5d9`.

**Experimental prerelease, not stable. Hardware acceptance: NOT RUN. Not HACS approved.**

## Attribution and licensing uncertainty

No LICENSE was present at the upstream baseline; staging inspection reported GitHub `license: null`. Redistribution permission is **not established**. Public availability is not permission. This user-requested publication does not resolve that uncertainty or grant rights to third-party code. No MIT or replacement license is asserted. Preserve attribution and any applicable notices. See [UPSTREAM-NOTICE.md](UPSTREAM-NOTICE.md). No upstream permission request was made.

## Disclaimer

Not affiliated with, endorsed, sponsored or supported by Xiaomi or CUKTECH. Product names and trademarks belong to their owners and describe compatibility only. No vendor logos are included.

Provided AS IS, without warranty of any kind. Use at your own risk. To the maximum extent permitted by applicable law, authors and contributors disclaim liability for damage, data loss, malfunction or charging interruption. This does not exclude liability that cannot legally be excluded, grant source-code rights, or replace upstream permissions. Do not rely on this integration as a safety mechanism or bypass hardware protections.

## Features and limits

Local Bluetooth communication with the CUKTECH 10 Ultra / AD1204. C1/C2/C3/USB-A switches, USB-A low-current control, four charging scenes, estimated power/voltage/current and total/per-port cumulative energy in kWh. Energy is an estimate, not calibrated billing data.

Recent coherent samples are required for live values; missing telemetry becomes unavailable, not zero. Historical energy remains readable offline. Energy restoration does not bridge restart, disconnect or long gaps. Commands require a fresh observed control mask; queued controls expire and are invalidated across sessions. Requested/pending state is separate from observations. Transport success or matching readback is **not electrical acknowledgement**. Protocol properties 7/17/18/21 remain unresolved; no guessed charging protocols, cables or attached devices are exposed.

Physical BLE enrollment, reconnect/load readback, firmware/electrical behavior, crash recovery, long-term statistics migrations and wider HA-version support are unverified. No production or hardware installation was performed for this release.

## Experimental installation

Use a test HA instance and supported Bluetooth adapter. Back up your configuration. Copy `custom_components/cuktech_10u` into the HA config directory, restart, then add **CUKTECH 10 Ultra** in Devices & services. Enter your own address/token privately in the config flow. Automatic token import may read owner-installed Xiaomi integration configuration on the same instance. Never publish tokens, HA storage, diagnostics or addresses. This repository has HACS-compatible integration layout/metadata only; HACS installation and approval have not been verified. The release ZIP contains only the `custom_components/cuktech_10u/` subtree.

## Reproducible software validation

Requires Docker. Run from the repository root:

```sh
sh scripts/test.sh
```

The runner uses digest-pinned Home Assistant **2026.11.3**, UID/GID 65534, no network, read-only source/root, dropped capabilities and private scratch. Pre-pull the pinned image if necessary; the test container itself has no network. CI runs the same full suite, not a stub.

**68 tests** cover synthetic BLE/GATT boundaries, command expiration, failure cleanup, freshness, energy and metadata/package structure. Fixtures use deliberately synthetic addresses/tokens, never production data. The actual HA recorder/RestoreSensor test starts **two separate HA Python processes**, sharing only temporary SQLite and restore storage. It verifies `0.000139 kWh` restoration, a null startup integration baseline, no downtime accumulation and silent power becoming unavailable. HA persistence is real; telemetry/time and transport are synthetic. This is not a production restart or hardware test.

An additional independently reviewed five-energy-sensor lab recorded exact restoration and no restart/disconnect/gap bridging, but its private logs/databases are deliberately not published. The independent software review approved the original component fingerprint `808752910a153b645d56c537144152f2eda7c838215ea57a22a6dca751af1a59`; see `PUBLICATION.md` for release metadata differences. Review does not establish licensing permission or hardware acceptance.
