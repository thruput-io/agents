# Antigravity (`agy`) field run findings: `pr-review`

Field observations recorded on 2026-12-31 from running the `pr-review` skill under Antigravity (`agy`) across four
pull requests in the same repository.

## 1. Base64 `<session>` token causes ~35% flash startup failures and is not opaque

Source: `~/.gemini/skills/pr-review/SKILL.md:20-21`.

`PrepareReady.session` embeds a 76-character Base64-encoded `<workdir>` path
(`pr-review-session:L1VzZXJzL1NoYXJlZC93b3Jrc3BhY2UvQ29udHJhY3Qv...`) inside a prose prompt. Nine of 29 flash probe
spawns failed on `inspect` due to single-character corruption (`Q29udHJhY3Q` mutated to `Q29udHJhY2U` or
`Q29udHJhY2Q`): `02-reuse` failed three consecutive spawns on PR 65464, and four initial spawns plus one retry failed
on PR 65465. Base64 is also trivially reversible, and several failing subagents decoded `<workdir>` themselves.
Replacing it with a short random session ID (8–12 hex characters) mapped in a local state store removes both the
transcription failure rate and path disclosure.

## 2. Antigravity (`agy`) cannot enforce subagent boxing or Claude permission syntax

Source: `~/.gemini/skills/pr-review/SKILL.md:20-21`.

- **Global rules leak:** `<user_rules>` (`GEMINI.md`) are injected into `define_subagent` with no option to omit them,
  so flash subagents halted under Rule 1.2 on a token typo instead of checking their own prompt.
- **Coarse tool permissions:** `PrepareReady.permissions` emits Claude Code tool specs, whereas `agy`
  `define_subagent` exposes only `EnableWriteTools: true`. That bundles `run_command` with `write_file` and
  `edit_file`, and cannot scope `run_command` to `review-tool-probe.mjs*`.
- **Broken repo-wide search:** `02-reuse`, `06-dead-code`, and `13-context` cannot run repository-wide searches
  because the `agy` CLI has no standalone Grep, Glob, or Find tools and `inspect` forbids shell commands other than
  `review-tool-probe.mjs`.

## 3. Timer state machine and orchestration overhead

Source: `~/.gemini/skills/pr-review/SKILL.md:43-49`.

- **Full-context wakeup storm:** Spawning 13 subagents directly from the main agent triggers 13+ reactive wakeups that
  resend the full conversation even though the skill forbids acting on subagent replies. Running the fan-out inside
  `run_workflow` or a single coordinator subagent would isolate those turns.
- **Missing second 45s `ack` and exited-process checks on respawn:** Step 2.3 cancels timers only when all ledger
  slices are recorded, not when all spawned processes have exited. When a respawned probe errors before `ack`, the
  orchestrator sits through a 330s (`180s + 150s`) dead wait.

## 4. Forced unauthenticated `prepare` failure and PAT exposure in argv

Source: `~/.gemini/skills/pr-review/SKILL.md:31-37`, `~/.gemini/constitution/ADO.md:67`.

The instruction to omit `<token>` unless explicitly provided guarantees a failed HTTP 203/401 call and `<workdir>`
wipe before retrying on every private ADO or GitHub PR. Passing `<token>` as a positional CLI argument
(`prepare <url> <workdir> <token>`, `dispatch <workdir> <token>`) exposes the PAT in process listings (`ps`),
conflicting with `~/.gemini/constitution/ADO.md:67`. Reading credentials from environment variables or stdin eliminates
both the forced failure and argv exposure.

## 5. Redundant full repository fetch per PR (~45–54s each)

Every `prepare` clones or fetches into an isolated `<workdir>` without a shared bare cache or `git clone --reference`,
spending roughly 45–54s (~50s) per PR even across four PRs in the same repository.

## 6. 89 KB `dispatch` stdout payload

Source: `~/.gemini/skills/pr-review/SKILL.md:56-57`.

`dispatch` prints the entire `ledger` object (every rule's `examined` array and full evidence prose) alongside
`outcome` and `location`. That 89 KB stdout payload overflows the 46 KB tool output cap and truncates `outcome.inline`,
even though `ledger` is already persisted on disk.

## 7. Plugin distribution and manifest split

Source: `/Users/Shared/workspace/agents/plugin.json`.

`thruput-io/agents` `main` ships `agentplugins.config.json`, while `README.md` and `agy plugin install` require
`plugin.json`. `@agentplugins/cli@0.6.1 add` refuses local directories, and installing via `agy plugin install ../agents`
alongside `~/.gemini/skills/pr-review` duplicates the `pr-review` skill.

## 8. `ack` wrong-sentence response omits detailed ack instructions

Source: `tools/pr-review/src/client/sub/sub-commands.ts:122-139`,
`tools/pr-review/schemas/review-tool-probe.openapi.json:154,177`.

The OpenAPI contract describes the `ack` failure response as "more detailed instructions" and "The detailed
instructions when the sub agent has not acknowledged them". In implementation, `progressCommands.ack` delegates
directly to `BriefingController.instructions` and returns the byte-for-byte identical standard `Instructions` payload
(exit `1`), with no mismatch explanation and no step-by-step instructions on how to submit the exact required `ack`
sentence.
