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

count_ast_breakdown() {
  semgrep scan --no-git-ignore --json --metrics=off -l typescript -e "\$S;" \
    --exclude 'generated' \
    --exclude '*.g.*' \
    --exclude 'architecture*.ts' \
    "$1/tools/pr-review/src" \
    "$1/tools/pr-review/integration-test" \
    "$1/tools/pr-review/mock-server" | jq -r '
      reduce .results[] as $r (
        {prod: 0, test: 0};
        if ($r.path | test("(/integration-test/|/mock-server/|\\.(test|narrow-test|test-support|integration-test)\\.ts$)"))
        then .test += 1
        else .prod += 1
        end
      ) | "\(.prod) \(.test) \(.prod * 2 + .test)"
    '
}

prepare_snapshot() {
  rm -rf "$2" "$3"
  mkdir -p "$2"
  git -C "$PROJECT_ROOT" archive "$1" | tar -x -C "$2"
  rm -rf "$2/semgrep"
  cp -R "$PROJECT_ROOT/semgrep" "$2/semgrep"
  git -C "$2" init --quiet
  git -C "$2" add -A
  run_semgrep "$2" > "$3"
}

git -C "$PROJECT_ROOT" ls-files --cached --others --exclude-standard -z '*.sh' | xargs -0 shellcheck
semgrep --validate --config "$PROJECT_ROOT/semgrep/rules"
semgrep --test --metrics=off --config "$PROJECT_ROOT/semgrep/rules" "$PROJECT_ROOT/semgrep/targets"

ref=$("$PROJECT_ROOT/scripts/ratchet.sh" --ref)
ref_dir="$PROJECT_ROOT/build/reference"
ref_json="$PROJECT_ROOT/build/reference-semgrep.json"
prev_dir="$PROJECT_ROOT/build/previous"
prev_json="$PROJECT_ROOT/build/previous-semgrep.json"

prepare_snapshot "$ref" "$ref_dir" "$ref_json"
prepare_snapshot "${ref}~1" "$prev_dir" "$prev_json"
prev_ast=$(count_ast_breakdown "$prev_dir")
ref_ast=$(count_ast_breakdown "$ref_dir")
head_ast=$(count_ast_breakdown "$PROJECT_ROOT")

run_semgrep "$PROJECT_ROOT" | "$PROJECT_ROOT/scripts/check-semgrep-ceilings.sh" \
  "$PROJECT_ROOT/governance/ratcheted-semgrep-rules.txt" \
  "$ref_json" "$ref_dir" "$prev_json" "$prev_ast" "$ref_ast" "$head_ast"
rm -rf "$ref_dir" "$ref_json" "$prev_dir" "$prev_json"

npx --yes jscpd@5.4.3 --no-tips --exit-code 1 --ignore '**/package-lock.json,build/**' "$PROJECT_ROOT"
