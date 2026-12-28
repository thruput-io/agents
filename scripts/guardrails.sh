#!/usr/bin/env bash
set -euo pipefail

cd "$PROJECT_ROOT"

git ls-files --cached --others --exclude-standard -z '*.sh' | xargs -0 shellcheck
semgrep --test --metrics=off semgrep

ref=$("$PROJECT_ROOT/scripts/ratchet.sh" --ref)
ref_dir="$PROJECT_ROOT/build/reference"
ref_json="$PROJECT_ROOT/build/reference-semgrep.json"

rm -rf "$ref_dir" "$ref_json"
mkdir -p "$ref_dir"
git archive "$ref" | tar -x -C "$ref_dir"
rm -rf "$ref_dir/semgrep"
cp -R "$PROJECT_ROOT/semgrep" "$ref_dir/semgrep"
git -C "$ref_dir" init --quiet
git -C "$ref_dir" add -A
(
  cd "$ref_dir"
  semgrep scan --json --metrics=off \
    --config p/default \
    --config https://thruput.se/semgrep/all.yaml \
    --config semgrep \
    . > "$ref_json"
)
rm -rf "$ref_dir"

semgrep scan --json --metrics=off \
  --config p/default \
  --config https://thruput.se/semgrep/all.yaml \
  --config semgrep \
  . | "$PROJECT_ROOT/scripts/check-semgrep-ceilings.sh" "$PROJECT_ROOT/governance/ratcheted-semgrep-rules.txt" "$ref_json"
rm -f "$ref_json"

jscpd_out="$PROJECT_ROOT/build/jscpd"
"$PROJECT_ROOT/scripts/ratchet.sh" jscpd . \
  "npx --yes jscpd@5.4.3 --no-tips --silent --reporters json --output \"$jscpd_out\" --ignore '**/package-lock.json,build/**' . >/dev/null && jq '.statistics.total.clones' \"$jscpd_out/jscpd-report.json\""
rm -rf "$jscpd_out"
