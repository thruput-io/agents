# Repository Guardrails & Verification

Run the full verification chain from the repository root with `PROJECT_ROOT` set:

```sh
PROJECT_ROOT=$(git rev-parse --show-toplevel) ./scripts/verify.sh
```

## Rules for Coding Agents

1. **Work on feature branches and open PRs.** Direct pushes to protected branches (`review-tool` now, `main` after merge) are blocked by GitHub Branch Rulesets. Push to a feature branch and open a Pull Request targeting the protected branch.
2. **Never modify guardrail files.** GitHub's `workflows` permission blocks `[bot]` pushes to `.github/workflows/*` on every branch, and `.github/workflows/pr-check.yml` rejects any `[bot]` PR (and any mixed PR) that modifies `.github/`, `.gitignore`, `build.sh`, `governance/`, `scripts/`, `semgrep/`, `tools/pr-review/{.dependency-cruiser,biome,knip,tsconfig}.json`, `tools/pr-review/scripts/`, `tools/pr-review/src/architecture*.ts`, or `{scripts, allowScripts}` in `package.json`. On normal PRs, `pr-check.yml` executes the guardrails checked out from `origin/$BASE_REF`. Always fix the production code — never edit rules, configs, architecture tests, or verification scripts.
3. **Hard `0`-tolerance rules vs. live-ratcheted smells:**
   - **Hard `0`-tolerance (`0` allowed):** TypeScript (`tsc --noEmit`), Biome (`biome.json`), Knip (`knip` & `knip --strict`), `jscpd` duplication (`0` clones), test coverage (`>= 90%` lines and branches), `ArchUnitTS` (`src/architecture*.test.ts`), `dependency-cruiser` (`no-circular`, `not-to-unresolvable`, `no-orphans`), and every Semgrep rule **not** listed in `governance/ratcheted-semgrep-rules.txt`.
   - **Live-ratcheted against the reference branch (`<=` base):** Smell rules listed in `governance/ratcheted-semgrep-rules.txt`, `JSON.parse` / `JSON.stringify` line count (`tools/pr-review/scripts/ceilings.sh`), and `dependency-cruiser` `stable-dependencies` (`moreUnstable: true` in `tools/pr-review/scripts/coupling.sh`) are compared live against `REFERENCE_REF` (`origin/$BASE_REF` on PRs, defaulting locally to `@{upstream}`, then `origin/main`).
4. **Do not trade one smell for another.** Evading a smell rule by adding `<T>` generic visitor dispatch, parameter destructuring, getters/property bags, or dependencies toward more unstable modules (`I = Ce / (Ca + Ce)`) will breach those rules' live reference counts. Simplify and encapsulate behavior directly on domain objects instead.
5. **Ceilings shrink automatically on merge.** Because baselines are computed live from the protected reference branch, no baseline or `.count` files exist in Git — every improvement merged to the protected branch automatically becomes the new ceiling.
