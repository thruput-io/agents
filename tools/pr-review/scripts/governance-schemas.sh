#!/usr/bin/env bash
set -euo pipefail

tool="$PROJECT_ROOT/tools/pr-review"
governance="$PROJECT_ROOT/schemas/governance"

for name in rules principles definitions; do
	npx --yes @sourcemeta/jsonschema@17.0.0 bundle "$governance/$name.schema.json" --resolve "$governance" --without-id |
		jq 'walk(if type == "object" and has("$ref") and length > 1 then {allOf: [{"$ref": ."$ref"}, del(."$ref")]} else . end)' \
			> "$tool/schemas/$name.g.schema.json"
done
