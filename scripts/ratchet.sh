#!/usr/bin/env bash
set -euo pipefail

name="$1"
subpath="$2"
metric_cmd="$3"

ref_dir="$PROJECT_ROOT/build/ratchet-$name"

rm -rf "$ref_dir"
mkdir -p "$ref_dir"
git -C "$PROJECT_ROOT" archive "$REFERENCE_REF" "$subpath" | tar -x -C "$ref_dir"

limit=$(cd "$ref_dir" && bash -c "$metric_cmd")
rm -rf "$ref_dir"
actual=$(cd "$PROJECT_ROOT" && bash -c "$metric_cmd")

awk -v name="$name" -v actual="$actual" -v limit="$limit" '
  BEGIN {
    if (actual > limit) {
      printf "%s: %s > %s\n", name, actual, limit > "/dev/stderr"
      exit 1
    }
  }
'
