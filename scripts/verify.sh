#!/usr/bin/env bash
set -euo pipefail

jsonschema=(npx --yes @sourcemeta/jsonschema@17.0.0)

git -C "$PROJECT_ROOT" ls-files -z '*.sh' | xargs -0 -I{} shellcheck "$PROJECT_ROOT/{}"
shellcheck "$PROJECT_ROOT/.githooks/pre-push"
shasum --algorithm 256 --check --strict --quiet "$PROJECT_ROOT/guardrails.sha256"
semgrep --test --metrics=off "$PROJECT_ROOT/semgrep"

"$PROJECT_ROOT/scripts/declared-ids.schema.sh" > "$PROJECT_ROOT/schemas/governance/declared-ids.g.schema.json"
find "$PROJECT_ROOT/schemas" -name '*.schema.json' \
  ! -path "$PROJECT_ROOT/schemas/governance/rules.schema.json" \
  ! -path "$PROJECT_ROOT/schemas/governance/principles.schema.json" \
  ! -path "$PROJECT_ROOT/schemas/governance/rationales.schema.json" \
  -print0 | xargs -0 "${jsonschema[@]}" lint --resolve "$PROJECT_ROOT/schemas"
"${jsonschema[@]}" lint \
  "$PROJECT_ROOT/schemas/governance/rules.schema.json" \
  "$PROJECT_ROOT/schemas/governance/principles.schema.json" \
  "$PROJECT_ROOT/schemas/governance/rationales.schema.json" \
  --resolve "$PROJECT_ROOT/schemas" \
  --exclude unnecessary_allof_ref_wrapper_modern \
  --exclude unnecessary_allof_wrapper
"${jsonschema[@]}" metaschema "$PROJECT_ROOT/schemas" --resolve "$PROJECT_ROOT/schemas"
"${jsonschema[@]}" validate "$PROJECT_ROOT/schemas/governance/declared-ids.g.schema.json" "$PROJECT_ROOT/rules" --resolve "$PROJECT_ROOT/schemas"
"${jsonschema[@]}" validate "$PROJECT_ROOT/schemas/governance/rules.schema.json" "$PROJECT_ROOT/skills/pr-review/rules/Rules.yaml" --resolve "$PROJECT_ROOT/schemas"
"${jsonschema[@]}" validate "$PROJECT_ROOT/schemas/governance/principles.schema.json" "$PROJECT_ROOT/skills/pr-review/rules/Principles.yaml" --resolve "$PROJECT_ROOT/schemas"
"${jsonschema[@]}" validate "$PROJECT_ROOT/schemas/governance/definitions.schema.json" "$PROJECT_ROOT/skills/pr-review/rules/Definitions.yaml" --resolve "$PROJECT_ROOT/schemas"

npm --prefix "$PROJECT_ROOT/skills/pr-review" ci --no-audit --no-fund
npm --prefix "$PROJECT_ROOT/skills/pr-review" run verify
npx --yes @agentplugins/cli@0.6.1 audit "$PROJECT_ROOT"

"$PROJECT_ROOT/skills/pr-review/dist/bin/review-tool.mjs" -h
"$PROJECT_ROOT/skills/pr-review/dist/bin/review-tool-probe.mjs" -h
