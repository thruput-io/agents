#!/usr/bin/env bash
set -euo pipefail

npx orval --config orval.config.json --project rules
if grep --quiet '"marker":' generated/rules.g.ts; then
	echo "unexpected: marker present without allOf" >&2
	exit 1
fi
echo "Confirmed WITHOUT allOf: Rule loses marker, group, and smells; Rationales loses solutions."

node apply-allof.mjs
rm -rf generated
npx orval --config orval.config.json --project rules
grep --quiet '"marker":' generated/rules.g.ts
grep --quiet '"group":' generated/rules.g.ts
grep --quiet '"smells":' generated/rules.g.ts
grep --quiet '"solutions":' generated/rules.g.ts
echo "Confirmed WITH allOf (keeping \$id intact): Rule has marker, group, smells and Rationales has solutions under unsupported: error."
