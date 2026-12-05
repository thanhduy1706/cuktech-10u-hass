<div align="center">

# CUKTECH 10 Ultra

### Local Bluetooth. Native Home Assistant.

Monitor four charging ports, track estimated energy and control output directly from Home Assistant.

[![Offline integration tests](https://github.com/thanhduy1706/cuktech-10u-hass/actions/workflows/test.yml/badge.svg)](https://github.com/thanhduy1706/cuktech-10u-hass/actions/workflows/test.yml)
[![Release](https://img.shields.io/github/v/release/thanhduy1706/cuktech-10u-hass)](https://github.com/thanhduy1706/cuktech-10u-hass/releases)
[![Transport: local BLE](https://img.shields.io/badge/Transport-local_BLE-00A4B4)](#before-you-install)
[![Home Assistant custom integration](https://img.shields.io/badge/Home_Assistant-custom_integration-18BCF2?logo=homeassistant&logoColor=white)](#installation)

[![Open this repository in HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=thanhduy1706&repository=cuktech-10u-hass&category=integration)

**[Install](#installation) · [Screenshots](#screenshots) · [Features](#features) · [Troubleshooting](#troubleshooting) · [Releases](https://github.com/thanhduy1706/cuktech-10u-hass/releases)**

</div>

Built for the **CUKTECH 10 Ultra (AD1204 / `njcuk.fitting.ad1204`)**, with English entity names and charging-scene options. **The maintainer reports the mod working on their own hardware.** Automated regression coverage is reproducible on **Home Assistant 2026.11.3**; other firmware and HA versions may behave differently.

> **Community integration.** Not affiliated with CUKTECH or Xiaomi, not part of Home Assistant Core and not listed in the HACS default catalog. The HACS button opens this custom repository; it requires HACS to be installed. **[v1.0.0 is the stable release](https://github.com/thanhduy1706/cuktech-10u-hass/releases/tag/v1.0.0)**.

## Screenshots

Actual browser captures of the maintainer's **optional CUKTECH Studio companion dashboard**, taken on December 5, 2026. This dashboard is separate from the core integration: its frontend and installation are **not included in this repository or the integration ZIP**. Installing the integration provides native HA entities and controls, not this layout.

**Desktop · dark theme, charging-mode menu open**

![CUKTECH Studio desktop dashboard with per-port readings, power history and English charging modes](docs/images/dashboard-desktop.png)

**Mobile · single-viewport layout, charging-mode menu open**

<img src="docs/images/dashboard-mobile.png" alt="CUKTECH Studio mobile dashboard with the English charging-mode menu open" width="390">

The captures show the observed idle state (0 W), not simulated charging data or proof of electrical output. Navigation/account details were cropped out; telemetry was not edited.

## Features

| Area | Exposed in Home Assistant |
| --- | --- |
| Monitoring | Estimated power, voltage and current for C1, C2, C3 and USB-A; total power |
| Energy | Cumulative estimated kWh for each port and the total, restored across HA restarts |
| Status | Per-port “supplying power” binary sensors |
| Controls | Individual C1/C2/C3/USB-A output switches and USB-A low-current switch |
| Charging scene | **AI Smart**, **Digital Ecosystem**, **Ultra-fast Single Charging**, **Balanced Output** |
| Screen timeout | 1, 5, 10 or 30 minutes, or **Always on**, using the source-defined device setting |
| Refresh | Read-only telemetry polling, configurable from **5–300 seconds** (default **10**) |

Communication with the charger is local over BLE. This integration has **no Xiaomi account sign-in or cloud token-fetching service**. It accepts a device token you already own, or imports one from supported integrations on the same HA instance.

## Before you install

- A CUKTECH 10 Ultra / AD1204, powered on and within BLE range. Other CUKTECH models are not claimed compatible.
- Home Assistant with its [Bluetooth integration](https://www.home-assistant.io/integrations/bluetooth/) configured and a **connectable** BLE adapter or connection-capable Bluetooth proxy. The path must support active GATT connections, not just advertisement forwarding. Proxy-specific compatibility has not been separately qualified here.
- Your charger's Bluetooth MAC address and **12-byte / 24-hex-character device token**, or an existing supported local token cache (see below).
- A backup of your HA configuration before installing or updating custom components.

## Installation

### HACS custom repository

[![Open this repository in HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=thanhduy1706&repository=cuktech-10u-hass&category=integration)

With HACS already installed, use the button above to open this repository. Prefer manual setup? Follow the same steps below:

1. In HACS, open the menu → **Custom repositories**.
2. Add `https://github.com/thanhduy1706/cuktech-10u-hass` with category **Integration**.
3. Find **CUKTECH 10 Ultra** and select the latest published stable version. The stable release line starts at **v1.0.0**; read the release notes before updating.
4. Download, restart Home Assistant, then follow **Add the charger** below.

HACS uses the repository's `custom_components/cuktech_10u` directory; the downloadable ZIP is for manual installation. The layout and metadata pass offline HACS-schema/package checks. An end-to-end installation through the HACS UI has not yet been independently recorded; manual installation is also available.

### Manual installation

1. Download `cuktech_10u.zip` attached to the [v1.0.0 stable release](https://github.com/thanhduy1706/cuktech-10u-hass/releases/tag/v1.0.0), or download the repository source for a specific revision. Verify the ZIP against the attached `SHA256SUMS`.
2. Extract/copy **only** `custom_components/cuktech_10u` into your Home Assistant configuration directory. The final path must be:

   ```text
   <HA configuration directory>/
   └── custom_components/
       └── cuktech_10u/
           ├── __init__.py
           ├── manifest.json
           ├── token_import.py
           └── …
   ```

   Do not create a nested `cuktech_10u/custom_components/cuktech_10u` directory. No YAML platform configuration is needed.
3. Restart Home Assistant.

### Add the charger

1. Open **Settings → Devices & services → Add integration → CUKTECH 10 Ultra**.
2. Allow the initial Bluetooth scan to complete. Select the discovered charger, or enter its Bluetooth MAC address manually.
3. Enter its **24-character hexadecimal token**, or leave the token empty to attempt local import.
4. Submit and wait for connection/authentication. The device is added only after validation succeeds.
5. Open the device to view entities. Use the integration's **Configure** action to change the telemetry refresh interval; this option does not change charging settings.

### Local token import

With the token field empty, the integration checks existing owner-installed configuration files under the **same HA configuration directory**:

| Integration cache | Files read | Matching |
| --- | --- | --- |
| `xiaomi_miot` | `.storage/xiaomi_miot/devices-*-*.json` | AD1204 model and selected MAC address |
| `xiaomi_home` | `.storage/xiaomi_home/miot_devices/*.dict` | AD1204 model; candidate tokens are authenticated against the selected charger |

Only valid 24-hex-character tokens are candidates. Import does not log in to Xiaomi, create those caches, or guarantee that every third-party cache format contains a usable token. If none validates, enter your own token manually. Do not edit or publish HA `.storage` files to troubleshoot this integration.

## Understanding readings and controls

- Live entities require recent observations. Missing, stale or disconnected telemetry becomes **unavailable**, not a fabricated zero. A partial port update does not create a mixed-age total.
- Energy is estimated from observed power, **not a calibrated billing meter**. Accumulated values survive normal HA restoration and remain readable offline; restart, disconnect and long sampling gaps are not filled with assumed consumption.
- Switches and the scene selector report observed state rather than optimistic success. Commands depend on fresh properties; pending requests expire and do not replay into a later BLE session. A successful transport write or matching protocol readback is not an electrical measurement.
- **Screen timeout → Always on** sets the documented screen-timeout enum; it does not silently change the separate idle-screen setting. See [device settings and protocol evidence](docs/device-settings.md).
- Unknown protocol properties remain raw. There are no advertised PD/PPS protocol selectors, cable identification, attached-device detection or language controls. A genuine temperature field, four-hour USB-A behavior and the exact “ADC Assistant” mapping remain unverified; no guessed sensor, timer or ADC switch is included.

## Updates and rollback

Back up first and read the [changelog](CHANGELOG.md). In HACS, choose the desired version and download it; for manual installs, replace the component directory with the selected version. Restart HA after either method. Keep your existing integration entry—do not delete/re-add it just to update. To roll back, install the previous release the same way and restore your backup if necessary. `main` may contain documentation changes not yet present in a tagged download.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Integration not listed | Verify the folder path and `manifest.json`, restart HA, and check logs for `custom_components.cuktech_10u`. |
| Charger not discovered | Check power, range and HA Bluetooth status. Ensure the adapter/proxy supports connections. Enter the correct Bluetooth MAC manually if needed. |
| Cannot connect / no connection slots | Check Bluetooth connection capacity and range. Temporarily close other apps actively connecting to the charger, then retry. |
| Invalid token / authentication failed | Use the 24-hex-character token for this charger, not an account password, HA access token or arbitrary 32-character token. |
| Local import failed | Confirm a supported cache exists on this HA instance and contains an AD1204 token; otherwise provide the device token manually. |
| Unavailable readings or controls | Check BLE connectivity and wait for fresh telemetry. Do not interpret unavailable as zero power or repeatedly send commands while disconnected. |
| Scene/switch does not immediately change | Wait for observed property updates. Expired or failed commands do not override actual state. |
| Energy stays flat while offline | Expected: the integration does not estimate consumption during missing samples. |

Still stuck? Open a [bug report](https://github.com/thanhduy1706/cuktech-10u-hass/issues/new/choose) with HA/integration versions, firmware if known, connection type, steps and **redacted** logs. Never include tokens, full addresses, configuration exports or databases.

## FAQ

**Does it need Xiaomi credentials?** No. There is no direct Xiaomi login. You need a device token; optional import reads an existing local cache.

**Does it control every CUKTECH product?** No. The supported target is AD1204. Similar branding does not imply protocol compatibility.

**Can I add energy to a dashboard?** The integration exposes cumulative energy sensors in kWh with HA energy metadata. Use those sensors in your dashboards; treat values as estimates and avoid counting both the total and all its ports as independent consumption.

**Is the UI English?** English entity labels and all four native scene options are included. A Simplified Chinese translation is also provided; HA chooses translated labels according to its language settings.

**Is the pictured dashboard included?** No. The [screenshots](#screenshots) show the maintainer's separate optional companion dashboard. This repository distributes the integration and its native Home Assistant entities; the pictured frontend is not packaged here.

## Development and validation

See [CONTRIBUTING.md](CONTRIBUTING.md) for the isolated test/package commands and [SECURITY.md](SECURITY.md) for private reporting guidance. The full **77-test** suite runs against digest-pinned HA **2026.11.3**, including two real HA processes with temporary recorder/restore storage. BLE transport and telemetry in those tests are synthetic; the maintainer's hardware report is separate evidence. See [PUBLICATION.md](PUBLICATION.md) for the original release provenance.

## Attribution and notice

Unofficial; not affiliated with or endorsed by Xiaomi or CUKTECH. Product names describe compatibility only. Provided as-is; do not use this integration as a safety mechanism or bypass hardware protections.

Based on [archiveduser/cuktech-10u-hass](https://github.com/archiveduser/cuktech-10u-hass), by archiveduser and contributors. Upstream licensing remains unspecified; no replacement license is asserted. Attribution and the factual licensing notice are preserved in [UPSTREAM-NOTICE.md](UPSTREAM-NOTICE.md).
