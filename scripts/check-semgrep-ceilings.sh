#!/usr/bin/env bash
set -euo pipefail

rules_file="$1"
ref_json_file="$2"
allowed=$(jq -Rn '[inputs | select(length > 0)]' < "$rules_file")

jq -e --argjson allowed "$allowed" --slurpfile ref "$ref_json_file" '
  . as $head
  | ($ref[0].results | group_by(.check_id) | map({(.[0].check_id): length}) | add // {}) as $ceilings
  | (
      [
        $head.results[]
        | . as $hit
        | select(($allowed | index($hit.check_id)) == null)
        | "\($hit.path):\($hit.start.line): \($hit.check_id): \($hit.extra.message)"
      ]
      + [
        $allowed[]
        | . as $id
        | [$head.results[] | select(.check_id == $id)] as $hits
        | ($ceilings[$id] // 0) as $limit
        | select(($hits | length) > $limit)
        | "\($id): \($hits | length) > \($limit) (\($hits | map("\(.path):\(.start.line)") | join(", ")))"
      ]
    )
  | (.[] | . + "\n" | stderr | empty),
    (length == 0)
' >/dev/null
