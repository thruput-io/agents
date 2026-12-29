#!/usr/bin/env bash
set -euo pipefail

PROBE_BIN="$1"
MARKER="stalled-once"

if [ ! -f "$MARKER" ]; then
	touch "$MARKER"
	sleep 30
	exit 0
fi

exec "$(dirname "$0")/probe-agent.sh" "$PROBE_BIN"
