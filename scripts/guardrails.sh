#!/usr/bin/env bash
set -euo pipefail

run_semgrep() {
  (
    cd "$1"
    semgrep scan --json --metrics=off \
      --config p/default \
      --config https://thruput.se/semgrep/all.yaml \
      --config semgrep/rules \
      --exclude semgrep/targets \
      .
  )
}

git -C "$PROJECT_ROOT" ls-files --cached --others --exclude-standard -z '*.sh' | xargs -0 shellcheck
semgrep --test --metrics=off --config "$PROJECT_ROOT/semgrep/rules" "$PROJECT_ROOT/semgrep/targets"

ref=$("$PROJECT_ROOT/scripts/ratchet.sh" --ref)
ref_dir="$PROJECT_ROOT/build/reference"
ref_json="$PROJECT_ROOT/build/reference-semgrep.json"

rm -rf "$ref_dir" "$ref_json"
mkdir -p "$ref_dir"
git -C "$PROJECT_ROOT" archive "$ref" | tar -x -C "$ref_dir"
rm -rf "$ref_dir/semgrep"
cp -R "$PROJECT_ROOT/semgrep" "$ref_dir/semgrep"
git -C "$ref_dir" init --quiet
git -C "$ref_dir" add -A
run_semgrep "$ref_dir" > "$ref_json"

run_semgrep "$PROJECT_ROOT" | "$PROJECT_ROOT/scripts/check-semgrep-ceilings.sh" "$PROJECT_ROOT/governance/ratcheted-semgrep-rules.txt" "$ref_json" "$ref_dir"
rm -rf "$ref_dir" "$ref_json"

npx --yes jscpd@5.4.3 --no-tips --exit-code 1 --ignore '**/package-lock.json,build/**' "$PROJECT_ROOT"
