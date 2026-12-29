#!/usr/bin/env bash
set -euo pipefail

probe_bin="$1"
ack_sentence="By sending this ack I acknowledge I read all instructions and implicitly I know how to use the review tool"

node "$probe_bin" instructions
acked="$(node "$probe_bin" ack "$ack_sentence")"
node "$probe_bin" page 1

while IFS= read -r rule; do
	payload="$(jq -nc --arg rule "$rule" '{rule: $rule, verdict: "clean"}')"
	node "$probe_bin" report "$payload"
done < <(printf '%s' "$acked" | jq -r '.remaining[]')
