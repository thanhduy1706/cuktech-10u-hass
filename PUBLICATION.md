# Experimental publication 0.1.1

Approved baseline component aggregate: `808752910a153b645d56c537144152f2eda7c838215ea57a22a6dca751af1a59`.
Release component aggregate: `bd2aa55be85973a1358f420a2cc3c8921f4bfbfede0c447399d744c2f34b1587`.
Method: SHA-256 of `json.dumps(mapping, sort_keys=True).encode()`, mapping sorted relative `.py`/`.json` paths to each file's SHA-256, excluding caches.

Every component Python file and JSON except `manifest.json` is byte-for-byte unchanged from the approved snapshot. Manifest changes only: version 0.1.0 → 0.1.1 and documentation/issue links directed to this experimental fork. Component attribution notice was added as Markdown (outside that aggregate). No protocol or behavior change.

Fresh allowlisted export with new Git history. Excludes all private evidence, logs, databases, production configuration, and historical staging snapshots. Synthetic tests retained. Packaging tests use only extracted public HACS schema assignments rather than private evidence paths, and verify the component-only release archive with its attribution notice. No hardware acceptance, HACS approval, licensing grant or stability claim.

Run `sh scripts/test.sh` for the complete 68-test suite on the pinned HA image. Build with `python tests/offline_package.py /path/to/cuktech_10u.zip`.
