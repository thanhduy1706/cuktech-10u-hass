# Device settings and protocol evidence

The integration targets CUKTECH 10 Ultra / AD1204. These are community protocol findings, not a vendor API guarantee. No device setting is changed by installing or updating the integration.

## Screen timeout — available in v1.0.0

Open the charger's Home Assistant device page and select **Screen timeout → Always on**. This writes MIoT SIID **2**, PIID **6** (`screen_save_time`), unsigned byte **4**, using the existing `0110` setting marker. Other options are 1 minute = **5**, 5 minutes = **1**, 10 minutes = **2**, 30 minutes = **3**. This is an enum, not a bit mask; zero is not a valid setting.

The entity reports device readback rather than optimistic success. Missing, expired, disconnected or invalid readings are unknown/unavailable, never a default setting. Selecting Always on changes the screen-timeout setting only; PIID 19 (`screenoff_while_idle`) is independent. This version does not silently alter the idle-screen setting, wake the screen, or promise that firmware overrides cannot turn it off.

Evidence:
- [HA protocol mapping, immutable revision](https://github.com/kairui1108/cuktech-ble-ha-integration/blob/dd88486766a2f3d414ec63af178dd32a64ed54cf/custom_components/cuktech_charger/const.py#L99-L115).
- [Independent protocol research, PIIDs and firmware observations](https://github.com/Blank2007/cuktech-ultra-tray/blob/e8086d3d8375c5386b9a4802739cef05f121a537/docs/protocol-research.md#L300-L344).

## USB-A low current — existing switch, stricter validation

The existing **USB-A low current** entity retains its identifier. SIID **2**, PIID **15** (`usb_a_low_current`) uses values **0 = off**, **1 = on**, with existing marker **0100**. This is not a bit mask. Invalid non-binary readback now remains unknown rather than becoming true through type coercion. Non-boolean control requests are rejected.

**A four-hour keep-on guarantee is not established.** The inspected mappings document low-current mode, not its four-hour firmware behavior. PIIDs 8–12 describe countdowns in upstream research, but a countdown-to-off is not proof of low-current keep-on semantics. No duplicate four-hour switch, guessed timer command, periodic forced re-enable, or invented bit mask is provided.

Evidence: existing fork `client.py`/`coordinator.py`, plus the immutable upstream table linked above (PIID 15) and the HA mapping (PIID 15 values). Four-hour behavior needs an exact model/firmware source or capture before it can be promised.

## Temperature — not exposed by the inspected BLE protocol

No authoritative temperature property is present in the existing production/public component or the inspected upstream mappings. The independent research linked above reports scanning SIID 2 PIIDs 1–40 and services 1, 3–8 on its firmware, with no temperature property found. This does not establish a universal claim for every firmware revision.

No temperature entity is fabricated from port bytes, electrical readings, protocol masks, or estimated power. A genuine temperature sensor with Celsius/device-class/measurement metadata can only be added once a source-backed field and scaling are known. No threshold alert or notification is sent.

## “ADC Assistant” — unresolved label

No exact “ADC Assistant” setting or verified ADC property/flag was found in the inspected HA, macOS, tray or BLE-server sources. The name is not silently corrected to a different feature. Raw PIIDs **7** (`protocol_ctl`), **17** (`c_one_c_two_protocol`), **18** (`c_three_a_protocol`) and **21** (`protocol_ctl_extend`) are not evidence of an ADC flag. They are not repurposed into an unverified control.

To implement this safely, provide the exact device/app setting label (a redacted screenshot is sufficient to identify it), model/firmware and an authoritative mapping or protocol capture. No ADC action was applied to hardware.

## Validation boundaries

The maintainer reports the existing mod working on their hardware. The v1.0.0 screen setting is software-tested against the source-backed mapping; no independent physical setting-write acceptance was performed for this release. The separate CUKTECH Studio dashboard is not modified or packaged here. Upstream attribution and the unspecified-license notice remain in `UPSTREAM-NOTICE.md`.
