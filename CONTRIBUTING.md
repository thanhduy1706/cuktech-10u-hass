# Contributing

Keep changes focused and explain the observed problem, supported device/firmware and expected result. Do not include device tokens, full Bluetooth addresses, HA storage, production logs or databases. Use synthetic fixtures in tests. Preserve upstream attribution; this repository does not assert a replacement license.

## Run the regression suite

Requires Docker. From the repository root:

```sh
docker pull ghcr.io/home-assistant/home-assistant@sha256:24e541ddae5818bf8eb27898b9ba00d0c344a655aa5097e9e9bd4b19356be847
sh scripts/test.sh
```

The script asserts HA **2026.11.3** and runs all 77 tests. It uses no network inside the test container, a read-only source/root, an unprivileged UID, dropped capabilities and temporary scratch. No HA service restart or physical BLE access is needed. The persistence test launches two real HA Python processes using temporary SQLite/restore storage; telemetry and transport remain synthetic. Expected injected-failure tracebacks may appear even when the suite passes; check the final result and exit status.

## Build the manual-install ZIP

```sh
python3 tests/offline_package.py /path/outside/the/repository/cuktech_10u.zip
```

The archive contains `custom_components/cuktech_10u/`, including its attribution notice—not tests, documentation, Git history or deployment state. Extract it into an empty directory, inspect its members and compare file hashes with the source before distributing. Run the regression suite against extracted component files together with the repository tests. `tests/release_audit.py` supplies the package audit used by the tests; synthetic credential fixtures are deliberate, not examples of real user data.

## Pull requests

- Describe behavior changes and run the full suite, not just a mocked smoke test.
- Preserve English native charging-scene options and translation keys.
- Keep observed, pending and requested state distinct. Never turn unknown readings into zero, bridge missing energy intervals, or replay expired commands after reconnect.
- Do not expose guessed protocol controls. Supply evidence and regression tests for newly decoded properties.
- Keep hardware observations separate from automated software results. Do not test against someone else's production instance or change charging outputs without explicit authorization.

Documentation-only contributions should still check links, actual source behavior and package paths. GitHub Actions runs the same isolated suite on pushes and pull requests.
