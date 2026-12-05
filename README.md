# CUKTECH 10 Ultra for Home Assistant

A custom integration for the CUKTECH 10 Ultra charger (AD1204, `njcuk.fitting.ad1204`). It reads charging telemetry and controls the four outputs locally over Bluetooth.

[![Tests](https://github.com/thanhduy1706/cuktech-10u-hass/actions/workflows/test.yml/badge.svg)](https://github.com/thanhduy1706/cuktech-10u-hass/actions/workflows/test.yml)
[![Release](https://img.shields.io/github/v/release/thanhduy1706/cuktech-10u-hass)](https://github.com/thanhduy1706/cuktech-10u-hass/releases/latest)

## Installation

You need the AD1204 charger, Home Assistant with [Bluetooth](https://www.home-assistant.io/integrations/bluetooth/) configured, and the charger's Bluetooth address and device token. The adapter or Bluetooth proxy must support active GATT connections; advertisement forwarding alone is not enough. Other charger models and proxy configurations are not confirmed compatible. Regression tests use Home Assistant 2026.11.3.

Back up your Home Assistant configuration before installing a custom integration.

### With HACS

1. Open HACS → menu → **Custom repositories**.
2. Add `https://github.com/thanhduy1706/cuktech-10u-hass` with type **Integration**.
3. Download **CUKTECH 10 Ultra** and restart Home Assistant.

This is a custom repository, not an entry in the HACS default directory. HACS metadata is checked by automated tests; installation through its UI has not been independently verified.

### Without HACS

1. Download `cuktech_10u.zip` from the [latest release](https://github.com/thanhduy1706/cuktech-10u-hass/releases/latest) and verify it against the attached `SHA256SUMS`.
2. Extract it into your Home Assistant configuration directory. The resulting path must be `custom_components/cuktech_10u/manifest.json`, with no extra nested component directory.
3. Restart Home Assistant.

### Add the charger

1. Go to **Settings → Devices & services → Add integration → CUKTECH 10 Ultra**.
2. Wait for the Bluetooth scan, then select the charger or enter its Bluetooth MAC address.
3. Enter its 24-character hexadecimal device token. This is not a Xiaomi password or Home Assistant access token. You can leave the field empty to try [local token import](#local-token-import).
4. Submit. The integration validates the connection and token before adding the device.

Setup uses the UI; do not add a YAML platform block. The integration's **Configure** action sets the telemetry refresh interval from 5 to 300 seconds (default: 10 seconds), without changing charging settings.

### Local token import

If you leave the token field empty, the integration looks for an existing token in supported `xiaomi_miot` or `xiaomi_home` caches on the same Home Assistant instance. It validates candidate tokens against the selected charger. It does not sign in to Xiaomi or fetch tokens from the cloud.

Import depends on the installed integration's cache format and contents. If it fails, supply your own device token. Do not upload or edit Home Assistant `.storage` files to troubleshoot token import.

## Entities

The device page contains these native Home Assistant entities:

| Entity | Purpose |
| --- | --- |
| Power, voltage and current sensors | Estimated readings for C1, C2, C3 and USB-A, plus total power |
| Energy sensors | Estimated cumulative kWh per port and in total, restored across normal HA restarts |
| Supplying-power binary sensors | Charging activity on each port, separate from output enable state |
| Output switches | Enable or disable each of the four outputs |
| USB-A low-current switch | Control USB-A low-current mode |
| Charging scene selector | AI Smart, Digital Ecosystem, Ultra-fast Single Charging or Balanced Output |
| Screen timeout selector | 1, 5, 10 or 30 minutes, or Always on |

Live readings become unavailable when telemetry is stale or disconnected. Energy totals remain readable, but do not increase across missing samples. These are estimates, not billing-grade measurements; avoid counting both total energy and all port totals as separate consumption.

Controls report observed state rather than assuming a command succeeded. Wait for fresh telemetry after changing an output or scene. Matching readback is not independent proof of electrical output. **Screen timeout → Always on** changes the timeout setting, not the separate idle-screen behavior. Protocol selectors, cable identification and language controls are not exposed. See [device settings](docs/device-settings.md) for protocol evidence and the limits of USB-A low-current mode; a four-hour keep-on guarantee is not established.

For HomeKit, the separate [Homebridge adapter](https://github.com/thanhduy1706/homebridge-cuktech-10-ultra) uses this integration's entities over the Home Assistant REST API.

## Optional dashboard preview

The images below show the maintainer's separate CUKTECH Studio dashboard, not the native device page. Its frontend and installation are not included in this repository or the integration ZIP. The captures show idle readings (0 W), not a charging test; private navigation was cropped out.

<img src="docs/images/dashboard-desktop.png" alt="Optional CUKTECH Studio desktop dashboard with per-port readings and charging-scene menu" width="720">

<details>
<summary>Mobile dashboard preview</summary>

<img src="docs/images/dashboard-mobile.png" alt="Optional CUKTECH Studio dashboard in a mobile-width browser viewport" width="320">

</details>

## Troubleshooting

| Problem | Check |
| --- | --- |
| Integration is missing from Add integration | Check the component directory and `manifest.json`, restart HA, then inspect logs for `custom_components.cuktech_10u`. |
| Charger is not discovered or cannot connect | Check power, BLE range, adapter/proxy connection support and available connection slots. Close other apps actively connected to the charger, then retry. You can enter its Bluetooth MAC manually. |
| Token is rejected | Use this charger's 24-hex-character device token. If local import fails, enter the token manually. |
| Readings or controls are unavailable | Check Bluetooth connectivity and wait for new telemetry. Unavailable does not mean zero power. |
| A switch or scene does not change immediately | Wait for an observed property update. Do not repeatedly resend a command while disconnected. Failed or expired requests do not override observed state. |
| Energy stops increasing offline | Expected: missing telemetry is not filled with assumed consumption. |

[Report a problem](https://github.com/thanhduy1706/cuktech-10u-hass/issues/new/choose) with your HA and integration versions, connection type, reproduction steps and redacted logs. Keep tokens, device addresses, configuration exports and databases private. See [SECURITY.md](SECURITY.md) for security reports.

## Updates and development

Read the [changelog](CHANGELOG.md) and back up before updating. Download the chosen version in HACS, or replace the component directory for a manual install, then restart HA. Keep the existing integration entry. To roll back, reinstall the earlier release and restore your backup if needed.

[CONTRIBUTING.md](CONTRIBUTING.md) covers tests and packaging. Automated tests use synthetic BLE transport and telemetry, including real HA recorder/restore processes; they do not verify physical control or compatibility across firmware versions. See [PUBLICATION.md](PUBLICATION.md) for release provenance.

## Attribution and disclaimer

Based on [archiveduser/cuktech-10u-hass](https://github.com/archiveduser/cuktech-10u-hass), by archiveduser and contributors. Upstream licensing and redistribution permission remain unresolved. This repository does not apply a replacement license or grant rights to upstream code; see [UPSTREAM-NOTICE.md](UPSTREAM-NOTICE.md).

This is unofficial community software, not affiliated with, endorsed or supported by Xiaomi or CUKTECH. Product names and trademarks belong to their owners and describe compatibility only.

Provided AS IS, without warranty. Use at your own risk. To the extent permitted by law, contributors disclaim liability for damage, data loss, device malfunction or charging interruptions. Do not use this software as a safety mechanism or bypass hardware protections. Rights and liabilities that cannot legally be excluded are unaffected.
