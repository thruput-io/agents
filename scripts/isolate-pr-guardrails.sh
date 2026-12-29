#!/usr/bin/env bash
set -euo pipefail

changed=$(git diff --name-only "origin/$BASE_REF...HEAD" | LC_ALL=C sort -u)
base_files=$(git ls-tree -r --name-only "origin/$BASE_REF")
head_files=$(git ls-tree -r --name-only HEAD)
common_pkgs=$(
  printf '%s\n%s\n' "$base_files" "$head_files" \
    | awk '/\/package\.json$/' \
    | LC_ALL=C sort \
    | uniq -d
)
pkg_blobs=$(
  printf '%s\n' "$common_pkgs" \
    | awk -v r="origin/$BASE_REF" 'NF { print r ":" $0; print "HEAD:" $0 }' \
    | git cat-file --batch='' \
    | jq -cs '.'
)

jq -rn \
  --arg changed "$changed" \
  --arg base_files "$base_files" \
  --arg common_pkgs "$common_pkgs" \
  --argjson blobs "$pkg_blobs" \
  --arg pu "$PR_USER_TYPE" \
  --arg su "$SENDER_TYPE" \
  --arg ac "$ACTOR" \
  --arg ta "$TRIGGERING_ACTOR" '
  def lines($s): $s | split("\n") | map(select(length > 0));
  def is_root_guard:
    test("^(\\.github/|Brewfile$|\\.gitignore$|build\\.sh$|governance/|scripts/|semgrep/)");
  def is_tool_guard($tools):
    [match("^(tools/[^/]+)/(.+)$")]
    | any(
        .captures[0].string as $dir
        | (($tools | index($dir)) != null)
        and (
          .captures[1].string
          | test(
              "^(\\.dependency-cruiser\\.json|biome\\.json|knip\\.json"
              + "|tsconfig\\.json|scripts/.*|src/architecture[^/]*\\.ts)$"
            )
        )
      );
  def is_guard($tools; $tampered):
    . as $path
    | is_root_guard or is_tool_guard($tools) or (($tampered | index($path)) != null);

  (lines($common_pkgs)) as $pkgs
  | [$pkgs[] | select(startswith("tools/")) | sub("/package\\.json$"; "")] as $tools
  | [range(0; $pkgs | length) as $i
     | select(
         ($blobs[2 * $i] | {scripts, allowScripts})
         != ($blobs[2 * $i + 1] | {scripts, allowScripts})
       )
     | $pkgs[$i]] as $tampered
  | (lines($changed)) as $diff
  | [$diff[] | select(is_guard($tools; $tampered))] as $guard
  | [$diff[] | select(is_guard($tools; $tampered) | not)] as $other
  | (
      [select(($guard | length) > 0 and ($other | length) > 0)
       | "Guardrail changes cannot be mixed with non-guardrail changes"]
      + [select(
           ($guard | length) > 0
           and (
             $pu != "User"
             or $su != "User"
             or ($ac | endswith("[bot]"))
             or ($ta | endswith("[bot]"))
           )
         )
         | "Guardrail changes cannot be authored or pushed by a GitHub App/Bot"]
    ) as $errors
  | ($errors[] | . + "\n" | stderr | empty),
    (select(($errors | length) > 0) | "" | halt_error(1)),
    (select(($guard | length) == 0)
     | lines($base_files)[]
     | select(is_guard($tools; [])))
' | xargs -r git checkout "origin/$BASE_REF" --
