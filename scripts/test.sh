#!/bin/sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
IMAGE=ghcr.io/home-assistant/home-assistant@sha256:24e541ddae5818bf8eb27898b9ba00d0c344a655aa5097e9e9bd4b19356be847
docker run --rm --user 65534:65534 --network none --read-only \
  --cap-drop ALL --security-opt no-new-privileges \
  --tmpfs /scratch:rw,nosuid,nodev,size=128m \
  -e TMPDIR=/scratch -e PYTHONDONTWRITEBYTECODE=1 \
  --mount "type=bind,src=$ROOT,dst=/release,readonly" \
  --workdir /release --entrypoint sh "$IMAGE" -c \
  'python -c "from homeassistant.const import __version__; assert __version__ == \"2026.11.3\"; print(\"HA_RUNTIME=\" + __version__)" && python -m unittest discover -s tests -v'
