#!/usr/bin/env bash
set -euo pipefail

ceilings_dir="$1"
ceilings=$(
  find "$ceilings_dir" -maxdepth 1 -type f -name '*.count' -exec grep -H '' {} + \
    | jq -Rn 'reduce inputs as $line ({}; . + ($line | capture("^.*/(?<id>[^/]+)\\.count:(?<n>[0-9]+)$") | {(.id): (.n | tonumber)}))'
)

jq -e --argjson ceilings "$ceilings" '
  . as $root
  | (
      [
        $root.results[]
        | . as $hit
        | select(($ceilings | has($hit.check_id)) | not)
        | "\($hit.path):\($hit.start.line): \($hit.check_id): \($hit.extra.message)"
      ]
      + [
        $ceilings
        | to_entries[]
        | . as $c
        | [$root.results[] | select(.check_id == $c.key)] as $hits
        | select(($hits | length) > $c.value)
        | "\($c.key): \($hits | length) > \($c.value) (\($hits | map("\(.path):\(.start.line)") | join(", ")))"
      ]
    )
  | (.[] | . + "\n" | stderr | empty),
    (length == 0)
' >/dev/null
