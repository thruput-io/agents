#!/usr/bin/env bash
set -euo pipefail

cd "$PROJECT_ROOT"

git ls-files --cached --others --exclude-standard -z '*.sh' '.githooks/*' | xargs -0 shellcheck
shasum --algorithm 256 --check --strict --quiet governance/guardrails.sha256
semgrep --test --metrics=off semgrep
semgrep scan --json --metrics=off \
  --config p/default \
  --config https://thruput.se/semgrep/all.yaml \
  --config semgrep \
  . | "$PROJECT_ROOT/scripts/check-semgrep-ceilings.sh" "$PROJECT_ROOT/ceilings"
npx --yes jscpd@5.4.3 --no-tips --exit-code 1 --ignore '**/package-lock.json,**/.dependency-cruiser-known-violations.json' .
