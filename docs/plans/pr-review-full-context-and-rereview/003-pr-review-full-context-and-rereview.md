# 003 — PR Review Full Context, Re-Review Reconciliation, and Dispute Settlement

| | |
|---|---|
| Plan | `docs/plans/pr-review-full-context-and-rereview/003-pr-review-full-context-and-rereview.md` |
| Branch | `adr-full-context-and-rereview` |
| Started | 2026-12-29 |
| Supersedes | [002](../pr-review-lean/002-pr-review-lean.md) (for remaining `pr-review` completion scope) |
| ADRs consulted | [0005](../../adrs/0005-structure-is-described-in-json-schema.md), [0006](../../adrs/0006-diffs-are-described-in-a-schema-of-our-own.md), [0007](../../adrs/0007-only-build-sh-changes-working-directory.md), [0009](../../adrs/0009-pr-review-is-governed-by-isolated-controllers-and-boxed-subagents.md), [0010](../../adrs/0010-ack-fails-fast-on-incapable-subagents.md), [0011](../../adrs/0011-use-git-for-git-operations.md) |
| ADRs added | [0012](../../adrs/0012-review-lifecycle-context-and-dispute-settlement.md), [0013](../../adrs/0013-pr-review-objectives-above-all.md) |
| Status | draft |

## Implementing Agent Instructions

Read this section in full before touching any code.

**Immutability once execution starts.**
Once any attempt writes an entry under `progress/`, this file is frozen. If a conflict, ambiguity, or unexpected tool
error arises during execution, stop immediately and return control to the human rather than editing this plan.

**Authority.**
Repository governance (`rules/Definitions.yaml`, `rules/Rules.yaml`, `rules/Principles.yaml`, `rules/Rationales.yaml`,
`rules/Axioms.yaml`) and ADRs (`docs/adrs/`, read highest number downward, with [ADR 0013] and [ADR 0012] superseding
earlier ADRs where they overlap) outrank this plan. Never modify guardrail files (`AGENTS.md` Rule 2).

**Scope and PR size.**
Execute milestones `M1`–`M6` in sequence. Keep every pull request under 400 changed lines (`Keep pull requests small`);
if a milestone approaches 350 lines, split it along its subagent seam (`M3a` / `M3b`) before opening the PR.

**Verification and definition of done.**
Every milestone requires TDD (failing test first), passing all applicable Focused-Scope Review Gates (`G1`–`G4`), and
`./build.sh` exiting `0` at the repository root before opening or merging its PR.

### Progress log

Maintain an append-only execution log:

- Create `docs/plans/pr-review-full-context-and-rereview/progress/003-attempt-{n}-{YYYY-MM-DD}.md` before the first
  code change, where `{n}` increments any prior attempt in `progress/`.
- At each milestone and review gate, append: scope touched, subagents run, gate verdicts, `./build.sh` summary, and
  commit/PR reference.
- **MUST NOT** edit, condense, or delete prior log entries, or amend/force-push commits carrying progress-log entries.

---

## Background

`tools/pr-review` currently builds, passes all unit and black-box tests on initial reviews, and enforces boxed probe
verdicts. Four gaps block promoting `review-tool` to `main`:

1. **Git delegation breach ([ADR 0011]).** Persistence computes diffs in TypeScript with the `diff` package instead of
   delegating diffing to Git, and omits unchanged lines of modified files.
2. **Missing `Full context` ([ADR 0012] §1–§2).** `prepare` spawns probes immediately, giving the main agent no phase
   to collect call sites of changed public symbols and covering verification code from the unpacked checkout.
3. **Missing re-review and dispute lifecycle ([ADR 0012] §3–§8).** Host adapters do not reconcile prior threads,
   exclude unchanged diffs on re-review, verify work-item/PR closure links, cap thread reopening on a second revisit,
   settle author-closed disputes and ping-pong cycles via the governance ladder, or honor third-developer precedence.
4. **Hallucinated published schemas ([ADR 0005], [ADR 0013]).** Stale files under `schemas/review/` describe commands
   and payloads that do not exist in the OpenAPI contracts or implementation.

### Plan Review Refinements Applied

Reviewing the initial draft against the codebase and ADRs surfaced four constraints baked into this plan:

- **[ADR 0012] supersedes [ADR 0009] §2 on dispatch timing:** [ADR 0009] is never edited; [ADR 0012] splits `prepare`
  and `dispatch` by higher ADR number.
- **Bias-free `Surface` derivation ([ADR 0013] §2 + [ADR 0012] §3):** The main agent never supplies arbitrary surface
  line numbers. It records thread actions via CLI commands, and deterministic code computes the `Surface` from Git refs
  (`prior-head..head` plus `base..head` hunks of unresolved/reopened threads).
- **Guardrail compliance (`AGENTS.md` Rule 2):** Removing `diff` from `package.json` `dependencies` is permitted by
  `pr-check.yml` (which guards `{scripts, allowScripts}`), keeping all feature PRs strictly non-guardrail.
- **PR size control:** Separating Git-backed surface (`M1`) from two-phase `prepare`/`dispatch` (`M2`) and splitting
  host re-review (`M3`) from dispute/ping-pong settlement (`M4`) keeps each PR under 400 lines.

### Goals

Ordered by [ADR 0013] priority:

1. **Git-backed whole-file `Surface` and `Full context` for every probe ([ADR 0011], [ADR 0012] §1–§2, [ADR 0013] §1–§3):**
   `prepare` unpacks a Git-backed checkout and returns without spawning probes; after the main agent collects call sites
   and covering verification code, `dispatch` validates and exposes `Full context` to probes while restricting
   violation anchors to `Surface` lines computed by Git.
2. **Deterministic re-review thread reconciliation and `Surface` reduction ([ADR 0012] §3–§5, [ADR 0013] §2):**
   On re-review, resolved threads close on the host, closure links to work items or PRs are verified before acceptance,
   diffs unchanged since `prior-head` are excluded from `Surface`, and reopening is blocked in code on a second revisit.
3. **Governance-ladder dispute settlement, ping-pong breaking, and third-developer precedence ([ADR 0012] §4, §6–§8):**
   Author-closed threads without valid fix/link and ping-pong cycles route to a boxed reasoning subagent climbing the
   governance ladder (`Rule` → `Principle` → `Rationale` → `Axiom` → `Value`), locking settled outcomes in code unless
   overridden by a third `Developer` in the loop.
4. **Single authoritative contract set and cross-harness / human usability ([ADR 0005], [ADR 0013] §3–§6):**
   Published `schemas/review/` schemas have zero hallucinated or duplicate shapes, `./build.sh` passes end-to-end,
   the skill runs unchanged across `opencode`, `claude`, `copilot`, and `agy`, and `review-tool` merges cleanly to
   `main`.

#### Cheapest passing interpretation

| Goal | Cheapest way to "pass" while missing the point | How the goal excludes it | Accepted by |
|---|---|---|---|
| 1 | Keep `diff` in TypeScript or spawn probes in `prepare` while passing context paths only in prose | `diff` dependency is removed; Git computes whole-file fragments; `prepare` spawns nothing; `dispatch` validates context files in `<session>/repo` and serves them via `review-tool-probe` | [D2](#discussions), [D7](#discussions) |
| 2 | Let the main agent pass hand-edited line ranges as `Surface`, or trust unverified closure links | Code computes `Surface` from `git diff` over `prior-head..head` and thread state; link targets are verified; second-revisit reopen is rejected in domain types | [D3](#discussions), [D4](#discussions), [D6](#discussions) |
| 3 | Let the main agent judge disputes inline in its own prompt or keep reopening ping-pong threads | Disputes and ping-pong cycles spawn a boxed reasoning probe climbing the full governance corpus; settled state is terminal except for a third `Developer` | [D4](#discussions), [D5](#discussions), [D6](#discussions) |
| 4 | Leave hallucinated `$defs` in `schemas/review/` unused, or test only one agent CLI | Hallucinated schemas are removed or derived from the single contract; CLI help and workflows run without agent-specific branches and pass `./build.sh` | [D6](#discussions), [D8](#discussions) |

### Non-goals

- Modifying repository guardrail scripts, linter configs, or architecture tests (`AGENTS.md` Rule 2; already completed
  in PR #71 and PR #75).
- Supporting VCS hosts beyond plain Git, GitHub, and Azure DevOps.
- Building a standalone web UI or daemon outside the CLI (`review-tool.mjs` and `review-tool-probe.mjs`).

## Summary

First, replace TypeScript diffing in persistence with a session Git repository (`base` and `head` commits) and `git diff`
whole-file output, dropping the `diff` dependency (`M1`). Next, split `prepare` from `dispatch` in the OpenAPI contracts
and controllers so the main agent collects call sites and verification code into `Full context` before probes launch
(`M2`). Then extend GitHub and Azure DevOps adapters and the session Git repo (`prior-head`) to reconcile threads,
verify work-item/PR links, enforce the second-revisit reopen cap, and compute narrowed re-review `Surface` in code
(`M3`). Add boxed reasoning-probe dispute settlement, ping-pong cycle breaking, settlement finality, and third-developer
precedence (`M4`). Remove hallucinated `schemas/review/` definitions and verify agent-agnostic and human CLI execution
(`M5`), then rebase and promote `review-tool` to `main` after PR #75 lands (`M6`).

## Assumptions, risks and preconditions

| Assumption, risk, or precondition | Tested / Evidence | Impact if false / Mitigation |
|---|---|---|
| Precondition: `git` CLI is available on `PATH` wherever `review-tool` runs | Verified locally in `./build.sh` and Ubuntu Actions runners | Update `SKILL.md` `compatibility` frontmatter to `Requires node and git.` in `M1` |
| Assumption: `git diff --unified=999999` emits complete unchanged context and added lines in one pass | Git documentation (`-U<n>` bounds context lines to file length when `<n>` exceeds file lines) | Tested in `M1` unit and narrow tests, including files larger than default context and binary/deleted files |
| Precondition: PR #76 (ADRs 0012 & 0013 + this plan) is merged to `review-tool` before `M1` starts | Open as PR #76 | Merge PR #76 before cutting `M1` branch |
| Precondition: PR #75 (`guardrails/main`) is merged to `main` before `M6` | Open as PR #75 | Required only at `M6` so `review-tool` -> `main` touches zero guardrail files |
| Risk: Host thread APIs differ between GitHub (GraphQL reviewThreads) and Azure DevOps (REST threads + status) | Existing OpenAPI/GraphQL specs bundled under `skills/pr-review/references/hosts/` | Fold both into one host-agnostic domain `Thread` aggregate at the perimeter (`G3` gate) |

## References

### Rejected alternatives

| Alternative | Evidence | Why rejected | Decision |
|---|---|---|---|
| Compute whole-file context in TypeScript with `diffLines` (open PR #74) | PR #74 implementation on `full-context` | Violates [ADR 0011] (*Delegate Git Operations to Git*); superseded by `M1` | [D7](#discussions) |
| Spawn probes inside `prepare` and let every probe search the whole repo for context | Current `MainController.prepare` | Diff-scoped fast probes lack repo-read permissions by design; violates [ADR 0012] §1–§2 and wastes tokens ([ADR 0013] §3) | [D2](#discussions), [D6](#discussions) |
| Let the main agent pass custom `Surface` line ranges on re-review | Checked against [ADR 0013] §2 | Introduces AI agent bias into `Surface` selection; deterministic Git + thread-state calculation in code eliminates bias | [D3](#discussions), [D6](#discussions) |

## Discussions

| Row | Decider | Question / Context | Answer (verbatim) |
|---|---|---|---|
| 1 | Human | Proposal to make `review-tool` mergeable to `main` immediately | "forget that, we need to a working \"full context\" in place and a \"re-review\" in place before merge" |
| 2 | Human | How `Full context` (`Definitions.yaml`) affects `prepare` and probe startup | "full-context is defined in defintinions.yaml it must be made avaible to subagents during review, so prepare cannot directly start review main agent must first collect conext files" |
| 3 | Human | Re-review thread and `Surface` rules | "Also of it is a rereview main agent must close threads and reduce surface or extend surface accordningly" and "Unchanged diffs should never be part of surface on re-review" |
| 4 | Human | Author-closed threads, comments, link verification, governance ladder, and reopen cap | "If a comment is closed by the author it should be reopened if main agent thinks it's invalid, if the author closed it with a comment main agent shuold read comment. Main agent must proceed up the rule lather and use a reasoing subagent for settling the 'dispute'. A comment can be closed with a refrence to a work item or other pr, then main agent must accept it directly after verifying the link. if a thread is not settled on a second revisit, main agent must not repoen thread again." |
| 5 | Human | Ping-pong cycles, settlement finality, and third-developer override | "'ping-pong' If second fix on a thread is done by chaning code back to similar as a previous state in review and therefore yet again will recieve or recieved another vialoation of same main agent should use dispute settlement to either favour one version as significantly better in terms of constiturion or decline both versions and call out for redesign. By main agent settled dispute or 'ping-pong' no objections are allowed other than third developer in the loop. Third developer in the loop always have highest presencde" |
| 6 | Human | Elevating the six historical `pr-review` goals to supreme architectural direction | "Plz make and adr that sets these objectives the objective abave all" |
| 7 | Human | Aligning `surfaceStore` diffing and re-review surface modification with [ADR 0011] via Git | "You know surface store today is in direct vialoation of adr 11" -> after proposing `<session>/repo` Git commits + `git diff`: "plz incorporate in plan" |
| 8 | Human | Fate of `schemas/review/sub-agent-controller.schema.json` | "sub-agent-controller.schema.json is completetly wrong with halllucinated payloads" and "ist all hallucinationed" |
| 9 | Human | Structuring, numbering, subagent orchestration, and review gates for this plan | "plz review plan, insert int plans directory an number uit accordningly, add how you will orchestrate it with subagents and review points, make use a 'review gates with focued scope'" |

## Open questions

- [x] Should `prepare` spawn probes directly? — Closed: no, separated into `prepare` then `dispatch` ([ADR 0012] §1, [D2](#discussions)).
- [x] How are whole-file context and narrowed re-review surfaces computed? — Closed: by Git in `<session>/repo` ([ADR 0011], [D7](#discussions)).
- [x] How are author-closed threads, ping-pong cycles, and third-developer comments settled? — Closed: [ADR 0012] §4–§8 ([D4](#discussions), [D5](#discussions)).

---

## Execution Plan

### Goal coverage

| Goal | Delivered by |
|---|---|
| 1 Git-backed whole-file `Surface` and `Full context` for every probe | `M1 — Git-backed whole-file surface`, `M2 — Two-phase prepare/dispatch and Full context` |
| 2 Deterministic re-review thread reconciliation and `Surface` reduction | `M3 — Host threads and Git-derived re-review Surface` |
| 3 Governance-ladder dispute settlement, ping-pong breaking, and third-developer precedence | `M4 — Dispute settlement, ping-pong breaking, and third-developer precedence` |
| 4 Single authoritative contract set and cross-harness / human usability | `M5 — Schema cleanup and cross-harness acceptance`, `M6 — Promote review-tool to main` |

### Running all tests

`./build.sh` at the repository root (existing; runs `scripts/verify.sh` and `scripts/build_site.sh`).

### Orchestration with Subagents and Review Gates with Focused Scope

The main implementing agent acts strictly as **Orchestrator**: it manages feature branches in `/Users/Shared/workspace/agents`,
sequences subagents, enforces review gates, appends to `progress/`, runs `./build.sh`, and pauses at Human Review Points.

#### Scoped Implementation Subagents

Within each milestone, the Orchestrator delegates non-overlapping units of work to `subagent` workers:

1. **Contract & Domain Worker (`general`):** Authors OpenAPI/JSON Schema updates, runs code generation, and writes failing
   domain/controller unit tests first (TDD) followed by immutable domain implementations.
2. **Perimeter & Adapter Worker (`general`):** Implements codecs, Git persistence, or host adapters against locked
   generated contracts (fanned out in parallel when adapters are independent, such as GitHub vs. Azure DevOps in `M3`).
3. **Black-Box Verification Worker (`general`):** Extends `mock-server` and `integration-test` suites without reading or
   editing production internals under `src/`, preventing test coupling to implementation details (`No gray tests`).

#### Focused-Scope Review Gates (`G1`–`G4`)

No milestone advances to the next layer or opens a PR until isolated review subagents (`isolated-subagent` with narrow
file lists and rule subsets) pass every applicable gate below. If a gate fails, only the worker owning that layer fixes
the defect and re-runs the gate.

| Gate | Trigger point | Focused file scope | Exact invariants checked |
|---|---|---|---|
| **G1 — Contract & Bias Gate** | Immediately after schema + codegen changes, before adapter coding | Changed files in `tools/pr-review/schemas/**`, `schemas/review/**`, and `src/codecs/**` | [ADR 0005], [ADR 0006], [ADR 0012], [ADR 0013] §2–§3: named `$defs`/schemas only, 1-to-1 codec mapping, no agent-chosen `Surface` lines or verdict overrides, minimal token payload |
| **G2 — Domain Encapsulation Gate** | After domain + controller unit tests turn green | Changed files in `tools/pr-review/src/domain/**` and `src/controller/**` | `Private constructor`, `Validating factory`, `Creation failure in the signature`, `Immutable by default`, `Tell, Don't Ask`, zero `unknown`/generics/type-tags/optionality, `ArchUnitTS` pass |
| **G3 — Git & Host Perimeter Gate** | After persistence, adapter, or `SKILL.md` changes | Changed files in `tools/pr-review/src/persistence/**`, `src/adapters/**`, `src/runtime/**`, and `skills/pr-review/**` | [ADR 0011] (zero custom Git/diff logic), [ADR 0007] (no `cd` in scripts), perimeter error folding, link-verification & reopen-cap enforcement, agent-agnostic `SKILL.md` |
| **G4 — Pre-PR Size, Build & Self-Review Gate** | Before opening or merging every milestone PR | `git diff <base>...HEAD` on the milestone branch | Diff `<= 400` lines, `./build.sh` exits `0` (`>= 90%` line/branch coverage, `0` clones/unused/lint), and boxed `pr-review` run on local git range `<repo>@<base>..HEAD` reports `0` violations |

#### Human Review Points (`R1`–`R6`)

| Point | When | Focused decision for the human |
|---|---|---|
| **R1** | End of `M1` (PR open & `G3`+`G4` green) | Approve Git-backed whole-file `Surface` PR and close superseded PR #74 |
| **R2** | End of `M2` (PR open & `G1`–`G4` green) | Lock two-phase `prepare` / `dispatch` + `Full context` CLI contracts and `SKILL.md` flow |
| **R3** | End of `M3` (PR open & `G1`–`G4` green) | Confirm GitHub & Azure DevOps re-review thread reconciliation and narrowed `Surface` behavior |
| **R4** | End of `M4` (PR open & `G1`–`G4` green) | Confirm governance-ladder dispute settlement, ping-pong breaking, and third-developer override |
| **R5** | End of `M5` (PR open & `G1`+`G4` green) | Confirm removal/alignment of stale `schemas/review/` files and cross-harness CLI verification |
| **R6** | End of `M6` (`review-tool` rebased on `main`) | Final approval to merge PR #64 (`review-tool` -> `main`) |

---

### Milestones

#### M1 — Git-backed whole-file surface

- **Summary:** Replace TypeScript diff calculation in change persistence with a session Git repository (`base` and `head`
  commits) and `git diff --unified=999999`, emitting interleaved whole-file `context` and `surface` fragments, removing
  the `diff` package, and updating `SKILL.md` compatibility for `git` (superseding PR #74).
- **Orchestration:** Perimeter Worker writes failing persistence unit/narrow tests first, implements Git-backed surface
  storage, and removes `diff`; Black-Box Worker verifies whole-file paging and context-line anchor rejection; run Gates
  `G3` and `G4`, then pause at **R1**.
- **Verification:** `surface-store` unit/narrow tests and black-box paging/anchoring integration tests pass with `diff`
  absent from `package.json`, Gates `G3` and `G4` pass, and `./build.sh` exits `0`.

#### M2 — Two-phase prepare/dispatch and Full context

- **Summary:** Split `prepare` (fetches change, builds session Git repo and initial `Surface`, returns session, checkout
  path, and changed file paths without spawning probes) from `dispatch` (accepts and validates collected call-site and
  verification-code paths inside the checkout, persists `Full context`, and spawns probes); expose `Full context`
  read-only in `review-tool-probe` while keeping violation anchors restricted to `Surface`; update `SKILL.md`.
- **Orchestration:** Contract & Domain Worker updates OpenAPI contracts and controller/domain TDD -> Gate `G1` & `G2`;
  Perimeter Worker implements codecs, context persistence, CLI routing, and `SKILL.md` -> Gate `G3`; Black-Box Worker
  updates integration harness for `prepare` -> `dispatch` -> `status` -> Gate `G4`, then pause at **R2**.
- **Verification:** Black-box integration tests prove `prepare` spawns zero processes, `dispatch` rejects paths outside
  the checkout, probes read collected `Full context` files, violation anchors on context files/lines fail with
  `notValid`, Gates `G1`–`G4` pass, and `./build.sh` exits `0`.

#### M3 — Host threads and Git-derived re-review Surface

- **Summary:** Extend GitHub and Azure DevOps adapters to read prior review threads and execute close/reopen mutations;
  record `prior-head` in the session Git repo; add main-agent thread reconciliation commands (close resolved threads,
  verify work-item/PR links on author closures, cap reopening at one revisit); compute re-review `Surface` in code from
  `git diff` (`prior-head..head` plus `base..head` hunks of unresolved/reopened threads, excluding unchanged diffs).
  Split into `M3a` (domain + Git re-review surface + GitHub) and `M3b` (Azure DevOps + full black-box matrix) if needed
  to stay under 400 lines per PR.
- **Orchestration:** Contract & Domain Worker models `Thread`, revisit count, link verification port, and re-review
  `Surface` rules -> Gates `G1` & `G2`; parallel Perimeter Workers implement GitHub and Azure DevOps thread adapters ->
  Gate `G3`; Black-Box Worker adds re-review mock-server scenarios -> Gate `G4`, then pause at **R3**.
- **Verification:** Black-box re-review integration tests across GitHub and Azure DevOps prove unchanged diffs are
  excluded from `Surface`, valid work-item/PR links settle closures, invalid unlinked closures reopen once, second
  revisit never reopens, Gates `G1`–`G4` pass, and `./build.sh` exits `0`.

#### M4 — Dispute settlement, ping-pong breaking, and third-developer precedence

- **Summary:** Add boxed reasoning-tier dispute settlement climbing the governance ladder (`Rule` → `Principle` →
  `Rationale` → `Axiom` → `Value`) over author comments and Git revision history; detect ping-pong cycles (second fix
  reverting toward a previously reviewed state and re-triggering the same violation) to either favor one version under
  the constitution or reject both and call for redesign; enforce finality in code except when overridden by a third
  `Developer` in the loop ([ADR 0012] §4, §6–§8).
- **Orchestration:** Contract & Domain Worker encodes dispute, ping-pong, finality, and third-developer states in domain
  TDD -> Gates `G1` & `G2`; Perimeter Worker wires reasoning-probe launch and CLI commands -> Gate `G3`; Black-Box
  Worker verifies dispute ladder climb, ping-pong redesign/favoring, finality, and third-developer override -> Gate
  `G4`, then pause at **R4**.
- **Verification:** Unit and black-box integration tests prove reasoning-probe settlement on disputed closures and
  ping-pong cycles, rejection of post-settlement objections from original participants, immediate override when a third
  `Developer` participates, Gates `G1`–`G4` pass, and `./build.sh` exits `0`.

#### M5 — Schema cleanup and cross-harness acceptance

- **Summary:** Remove or align stale hallucinated schemas under `schemas/review/` (`sub-agent-controller.schema.json`,
  `agent-instructions.schema.json`) so no second representation contradicts `tools/pr-review/schemas/*.openapi.json`;
  verify documented isolated spawn templates across `opencode`, `claude`, `copilot`, and `agy` plus direct human CLI
  execution without an agent session ([ADR 0013] §4–§6).
- **Orchestration:** Contract Worker prunes/aligns `schemas/review/` and site references -> Gate `G1`; four parallel
  verification subagents validate CLI/template compatibility for `opencode`, `claude`, `copilot`, `agy`, and direct
  human CLI invocation -> Gate `G4`, then pause at **R5**.
- **Verification:** `@sourcemeta/jsonschema`, `lychee`, `agentplugins audit`, human CLI smoke run, and `./build.sh` all
  exit `0` with zero stale schema definitions remaining.

#### M6 — Promote review-tool to main

- **Summary:** After guardrail PR #75 merges to `main`, rebase `review-tool` onto `main` so PR #64 carries zero
  guardrail file diffs, run the full verification suite against `origin/main`, and present PR #64 for merge.
- **Orchestration:** Orchestrator verifies `git diff --name-only origin/main...HEAD` against `pr-check.yml`
  `guard_paths`, runs Gate `G4`, and pauses at **R6**.
- **Verification:** `git diff --name-only origin/main...HEAD` touches zero guardrail paths, `./build.sh` with
  `REFERENCE_REF=origin/main` exits `0`, and GitHub checks on PR #64 are green.

[ADR 0005]: ../../adrs/0005-structure-is-described-in-json-schema.md
[ADR 0006]: ../../adrs/0006-diffs-are-described-in-a-schema-of-our-own.md
[ADR 0007]: ../../adrs/0007-only-build-sh-changes-working-directory.md
[ADR 0009]: ../../adrs/0009-pr-review-is-governed-by-isolated-controllers-and-boxed-subagents.md
[ADR 0011]: ../../adrs/0011-use-git-for-git-operations.md
[ADR 0012]: ../../adrs/0012-review-lifecycle-context-and-dispute-settlement.md
[ADR 0013]: ../../adrs/0013-pr-review-objectives-above-all.md
