#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -eq 1 ] && [ "$1" = "--ref" ]; then
  explicit=$(awk 'BEGIN { r = ENVIRON["REFERENCE_REF"]; print r }')
  if [ -n "$explicit" ]; then
    printf '%s\n' "$explicit"
    exit 0
  fi
  if git -C "$PROJECT_ROOT" rev-parse --verify --quiet origin/review-tool >/dev/null \
    && [ "$(git -C "$PROJECT_ROOT" merge-base HEAD origin/review-tool)" != "$(git -C "$PROJECT_ROOT" merge-base HEAD origin/main)" ]; then
    printf '%s\n' "origin/review-tool"
  else
    printf '%s\n' "origin/main"
  fi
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

limit=$(bash -c "cd \"\$1\" && $metric_cmd" _ "$ref_dir")
rm -rf "$ref_dir"
if [ "$#" -ge 4 ]; then
  actual=$(bash -c "$4")
else
  actual=$(bash -c "cd \"\$1\" && $metric_cmd" _ "$PROJECT_ROOT")
fi

if [ "$actual" -gt "$limit" ]; then
  printf '%s: %s > %s\n' "$name" "$actual" "$limit" >&2
  exit 1
fi
