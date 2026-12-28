#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -eq 1 ] && [ "$1" = "--ref" ]; then
  git -C "$PROJECT_ROOT" status --porcelain=v2 --branch | awk '
    /^# branch\.upstream / { u = $3 }
    END { r = ENVIRON["REFERENCE_REF"]; print (r != "" ? r : (u != "" ? u : "origin/main")) }
  '
  exit 0
fi

name="$1"
subpath="$2"
metric_cmd="$3"

ref=$("$0" --ref)
ref_dir="$PROJECT_ROOT/build/ratchet-$name"

rm -rf "$ref_dir"
mkdir -p "$ref_dir"
git -C "$PROJECT_ROOT" archive "$ref" "$subpath" | tar -x -C "$ref_dir"

if [ -d "$ref_dir/tools/pr-review" ]; then
  ln -s "$PROJECT_ROOT/tools/pr-review/node_modules" "$ref_dir/tools/pr-review/node_modules"
  ln -s "$PROJECT_ROOT/tools/pr-review/src/generated" "$ref_dir/tools/pr-review/src/generated"
  if [ ! -f "$ref_dir/tools/pr-review/.dependency-cruiser.json" ]; then
    cp "$PROJECT_ROOT/tools/pr-review/.dependency-cruiser.json" "$ref_dir/tools/pr-review/.dependency-cruiser.json"
  fi
fi

limit=$(cd "$ref_dir" && bash -c "$metric_cmd")
rm -rf "$ref_dir"
if [ "$#" -ge 4 ]; then
  actual=$(bash -c "$4")
else
  actual=$(cd "$PROJECT_ROOT" && bash -c "$metric_cmd")
fi

if [ "$actual" -gt "$limit" ]; then
  printf '%s: %s > %s\n' "$name" "$actual" "$limit" >&2
  exit 1
fi
