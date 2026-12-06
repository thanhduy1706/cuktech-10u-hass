# CUKTECH Studio companion card

Optional Lovelace card for the CUKTECH 10 Ultra Home Assistant integration. It reads Home Assistant entities and recorder history, and uses the existing integration services for charging scenes and output switches. HACS installs the integration only: it does **not** install this dashboard. Native entities work without the card.

## Manual installation

1. Install and configure the integration first. Confirm that its entities update in Home Assistant.
2. Create `config/www/cuktech-studio/` in your Home Assistant configuration directory.
3. Copy these files from this directory into it, keeping their relative names:
   - `cuktech-studio.js`
   - `cuktech-model.mjs`
   - `cuktech-motion.mjs`
   - `power-chart.bundle.mjs`
   - `ATTRIBUTION.md` and `THIRD-PARTY-NOTICES.md`
4. In **Settings → Dashboards → Resources**, add `/local/cuktech-studio/cuktech-studio.js?v=1` as a JavaScript module. Resources may require advanced mode. YAML-managed dashboards can register the same URL with `type: module` under `lovelace.resources`.
5. Add a manual card:

   ```yaml
   type: custom:cuktech-studio
   entity_prefix: cuktech_10_ultra_
   ```

`entity_prefix` is an example, also used as the fallback when omitted. Replace it with the common part of **your actual entity IDs**, after `sensor.`/`switch.`/`select.` and before a suffix such as `total_power` or `c1_output`. It must contain only lowercase letters, digits and underscores and end in an underscore. Recreate the card to change devices. Renamed entities must still share the expected suffixes; arbitrary per-entity mappings are not supported.

The card follows Home Assistant's current session and permissions. It contains no account credentials and does not connect directly to the charger or vendor cloud. Recorder must retain the five power sensors for recorded history. Unknown, stale and unavailable values are not replaced with invented readings; missing history can leave an empty plot. Output enabled and measured power delivery are different states.

Port labels are explicit user-entered aliases, not detected device names. They use the existing Home Assistant value store and are shared across cards for the current user; they are not partitioned by `entity_prefix`.

For updates, replace the runtime files together and increment the resource URL's `v` value, then reload the browser. No Node installation or build is required on Home Assistant. If the custom element is missing, check resource registration, file paths, browser cache and console errors. If values are unavailable, compare the prefix with Developer Tools → States and check integration freshness/permissions.

## Development and verification

Use Node.js 24 and the committed npm lockfile:

```sh
cd dashboard
npm ci --ignore-scripts
npm run build
npm test
npm audit
```

The build bundles pinned React/Recharts locally, updates the renderer content hash and manifest, and regenerates the third-party notices from bundled inputs. No CDN is used at runtime. Commit the generated bundle, manifest, card import and notices together. CI checks reproducibility against committed bytes.

`preview.html` contains **synthetic** telemetry and mocked controls, not a live authenticated Home Assistant session. Serve this directory with a local static HTTP server to inspect it. `recharts-browser-cases.js` is a self-contained async browser expression for the fixture: run it in the preview tab to test actual SVG curves, gaps, exact sample inspection and lifecycle cleanup. Node tests use Happy DOM and may report zero-size Recharts warnings because it does not perform browser layout. Neither fixture tests nor automated tests establish physical-device behavior.

## Rights and branding

See [ATTRIBUTION.md](ATTRIBUTION.md) and [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). The repository's unresolved upstream licensing status is documented in [UPSTREAM-NOTICE.md](../UPSTREAM-NOTICE.md); bundled dependency licenses do not resolve it or license the dashboard as a whole. No image logo is distributed with this card.
