#!/usr/bin/env bash
set -euo pipefail

tool="$PROJECT_ROOT/tools/pr-review"
ref=$(git -C "$PROJECT_ROOT" status --porcelain=v2 --branch | awk '
  /^# branch\.upstream / { u = $3 }
  END { r = ENVIRON["REFERENCE_REF"]; print (r != "" ? r : (u != "" ? u : "origin/main")) }
')
ref_dir="$PROJECT_ROOT/build/pr-review-coupling-ref"

rm -rf "$ref_dir"
mkdir -p "$ref_dir"
git -C "$PROJECT_ROOT" archive "$ref" tools/pr-review/src | tar -x -C "$ref_dir"
ln -s "$tool/node_modules" "$ref_dir/tools/pr-review/node_modules"
ln -s "$tool/src/generated" "$ref_dir/tools/pr-review/src/generated"
cp "$tool/.dependency-cruiser.json" "$ref_dir/tools/pr-review/.dependency-cruiser.json"

ref_out=$(cd "$ref_dir/tools/pr-review" && npx depcruise --config .dependency-cruiser.json --output-type json src)
rm -rf "$ref_dir"
head_out=$(cd "$tool" && npx depcruise --config .dependency-cruiser.json --output-type json src)

printf '%s\n%s\n' "$ref_out" "$head_out" | jq -es '
  .[0].summary.warn as $limit
  | .[1].summary.warn as $actual
  | if $actual > $limit then
      ([.[1].modules[].dependencies[] | select(.valid == false) | "\(.from) -> \(.to)"] | join(", ")) as $edges
      | ("stable-dependencies: \($actual) > \($limit) (\($edges))\n" | stderr | empty), false
    else
      true
    end
' >/dev/null
