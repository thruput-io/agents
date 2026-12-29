---
name: pr-review
description: Reviews a GitHub or Azure DevOps pull request, or a change in a plain git repository, against the thruput-io rules bundled with this skill (published at https://thruput.se/agents/), and posts one review with inline comments on the correct lines. Probes every rule in boxed subagents via controllers, so the reviewing agent never decides a verdict, cites each violation by rule and published URL, and groups comments into one review where the host allows. Use when the user gives a PR URL or asks for a rules-driven PR review.
compatibility: Requires node. Private GitHub PRs use GH_TOKEN; Azure DevOps PRs use AZURE_DEVOPS_EXT_PAT; local git ranges require no external binaries.
---

# PR Review Instructions

`<skill>` is the directory containing this `SKILL.md`. Do not read `.ts` source files or write inline `node -e` scripts; run `<skill>/dist/bin/review-tool.mjs` directly (`-h` prints usage).

## Operating Boundaries

- **This `SKILL.md` is strictly for the reviewing context (Main Agent) and must never be referenced, passed to, or read by subagents.**
- **Do not pre-examine inputs before calling `prepare`.** Pass `<url>` and `<workdir>` directly to `review-tool.mjs prepare` without first inspecting the PR, diff, repository files, or ruleset.
- **Inspect `<checkout>` read-only between `prepare` and `dispatch`** solely to collect repository-relative paths of call sites of changed public symbols and covering verification code. Never modify `<checkout>`, never touch other files in `<workdir>`, and never invoke `<skill>/dist/bin/review-tool-probe.mjs` from the Main Agent.
- **Do not author, alter, or inject instructions into probe subagents**, evaluate rules, or decide verdicts. The tool generates every probe's prompt and pipes it to `stdin`; your `spawn` template must only configure the boxed CLI runtime, isolation flags, model, timeout, and per-permission tool allowlist.
- **Cancel immediately without workarounds** on `tooLarge`, `refused`, or an unrecoverable `hostError` — report `failure` (and `details` if present) to the user and stop.

## 1. Prepare Checkout

1. Authenticate in the environment when required by the host using the operator's governed credential method (`GH_TOKEN` for GitHub; `AZURE_DEVOPS_EXT_PAT` for Azure DevOps).
2. Choose a fresh, empty `<workdir>` (e.g. `<tmp>/pr-review-<id>`) and run:

   ```sh
   mkdir -p <workdir>
   node <skill>/dist/bin/review-tool.mjs prepare '{"url":"<pr-url-or-local-repo@base..head>","workdir":"<workdir>"}'
   ```

3. Handle the JSON line printed by `prepare`:
   - **Exit `0` (`{ "session", "checkout", "changedFiles" }`)**: Save `<session>`, `<checkout>`, and `changedFiles` and proceed to Step 2.
   - **Exit `1` (`{ "failure", "details"? }`)**:
     - `notValid` or `workdirFailed`: fix the input per `details` and re-run `prepare`.
     - `tooLarge`, `refused`, `unknownFormat`, `hostError`: report `failure` and `details` to the user and stop immediately.

## 2. Collect Full Context and Dispatch Probes

1. Search `<checkout>` read-only for:
   - Call sites of public symbols added or modified in `changedFiles`
   - Covering verification code (unit, narrow, or integration tests exercising the changed files)
   Record each matching file's repository-relative POSIX path inside `<checkout>` (excluding files already in `changedFiles`, or `[]` when none exist).
2. Dispatch boxed probes by running:

   ```sh
   node <skill>/dist/bin/review-tool.mjs dispatch '<json>'
   ```

   Where `<json>` has the exact shape:

   ```json
   {
     "session": "<session>",
     "contextFiles": ["<repo-relative-path>"],
     "spawn": {
       "template": ["<cli>", "..."],
       "env": { "<VAR>": "<value>" },
       "models": { "fast": "<fast-model>", "reasoning": "<reasoning-model>" },
       "permissions": {
         "review-tool": ["..."],
         "repo-read": ["..."],
         "web": ["..."]
       }
     }
   }
   ```

   `review-tool.mjs dispatch` validates and persists `contextFiles` for probes (`review-tool-probe.mjs context`), launches each probe detached (no shell, `cwd` = `<repo-dir>` for repo-scoped probes and `<probe-dir>` for diff-only probes, prompt on `stdin`), and expands `<model>`, `<permission>`, `<max-time>`, `<probe-bin>`, `<isolated-dir>`, `<repo-dir>`, and `<probe-dir>` in `template` and `env`.

3. **Verified isolated `spawn` templates** (prevent rereading global/repo `AGENTS.md`, `CLAUDE.md`, `OPENCODE.md`, `GEMINI.md`):

   - **Claude Code**:
     ```json
     {
       "template": [
         "claude", "-p", "--model", "<model>",
         "--permission-mode", "dontAsk", "--permission-prompts", "none",
         "--no-session-persistence", "--disable-slash-commands",
         "--setting-sources=local", "--disallowedTools", "mcp__*",
         "--allowedTools", "<permission>"
       ],
       "env": {
         "CLAUDE_CODE_DISABLE_CLAUDE_MDS": "1",
         "CLAUDE_CODE_DISABLE_AUTO_MEMORY": "1",
         "CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS": "1",
         "ENABLE_CLAUDEAI_MCP_SERVERS": "false"
       },
       "models": { "fast": "sonnet", "reasoning": "opus" },
       "permissions": {
         "review-tool": ["Bash(node <probe-bin> *)"],
         "repo-read": ["Read", "Grep", "Glob"],
         "web": ["WebSearch", "WebFetch"]
       }
     }
     ```
   - **OpenCode V2** (replace `<provider>/<model>` with your active provider's fast and reasoning models):
     ```json
     {
       "template": ["opencode", "run", "--standalone", "--archived", "--auto", "--agent", "boxed", "-m", "<model>"],
       "env": {
         "OPENCODE_CONFIG_DIR": "<isolated-dir>",
         "OPENCODE_DISABLE_PROJECT_CONFIG": "1",
         "OPENCODE_DISABLE_CLAUDE_CODE": "1",
         "OPENCODE_DB": ":memory:",
         "OPENCODE_CONFIG_CONTENT": "{\"agents\":{\"boxed\":{\"mode\":\"primary\",\"permissions\":[{\"action\":\"*\",\"resource\":\"*\",\"effect\":\"deny\"},<permission>]}},\"policies\":[{\"action\":\"mcp.use\",\"resource\":\"*\",\"effect\":\"deny\"},{\"action\":\"skill.use\",\"resource\":\"*\",\"effect\":\"deny\"},{\"action\":\"plugin.use\",\"resource\":\"*\",\"effect\":\"deny\"}]}"
       },
       "models": { "fast": "<provider>/<fast-model>", "reasoning": "<provider>/<reasoning-model>" },
       "permissions": {
         "review-tool": ["{\"action\":\"shell\",\"resource\":\"node <probe-bin> *\",\"effect\":\"allow\"}"],
         "repo-read": ["{\"action\":\"read\",\"resource\":\"*\",\"effect\":\"allow\"}", "{\"action\":\"grep\",\"resource\":\"*\",\"effect\":\"allow\"}", "{\"action\":\"glob\",\"resource\":\"*\",\"effect\":\"allow\"}", "{\"action\":\"read\",\"resource\":\"**/AGENTS.md\",\"effect\":\"deny\"}", "{\"action\":\"read\",\"resource\":\"**/CLAUDE.md\",\"effect\":\"deny\"}"],
         "web": ["{\"action\":\"websearch\",\"resource\":\"*\",\"effect\":\"allow\"}", "{\"action\":\"webfetch\",\"resource\":\"*\",\"effect\":\"allow\"}"]
       }
     }
     ```
   - **Copilot CLI**:
     ```json
     {
       "template": [
         "copilot", "--model", "<model>", "--silent",
         "--no-custom-instructions", "--no-ask-user", "--no-auto-update", "--no-color",
         "--disable-builtin-mcps", "--disable-mcp-server=computer-use", "--disallow-temp-dir",
         "--allow-tool", "<permission>"
       ],
       "env": {
         "COPILOT_HOME": "<isolated-dir>",
         "COPILOT_AUTO_UPDATE": "false"
       },
       "models": { "fast": "auto", "reasoning": "auto" },
       "permissions": {
         "review-tool": ["shell(node <probe-bin>:*)"],
         "repo-read": ["read(<repo-dir>)"],
         "web": ["url(*)"]
       }
     }
     ```
   - **Antigravity (`agy`)**:
     ```json
     {
       "template": ["agy", "chat", "--mode", "agent", "--model", "<model>", "--allow", "<permission>", "--quiet", "-"],
       "env": { "HOME": "<isolated-dir>" },
       "models": { "fast": "fast", "reasoning": "reasoning" },
       "permissions": {
         "review-tool": ["node <probe-bin>"],
         "repo-read": ["<repo-dir>"],
         "web": ["https://*"]
       }
     }
     ```

4. Handle the JSON line printed by `dispatch`:
   - **Exit `0` (`{ "session" }`)**: Proceed to Step 3.
   - **Exit `1` (`{ "failure", "details"? }`)**: Fix `contextFiles` or `spawn` per `details` (`notValid` or `notStarted`) and re-run `dispatch`.

## 3. Monitor Until Posted

Subagents judge every assigned rule and report via `review-tool-probe.mjs report`. When the final rule across all probes is reported, the tool automatically posts the review to the host and terminates each finished probe.

1. Check progress periodically with:

   ```sh
   node <skill>/dist/bin/review-tool.mjs status <session>
   ```

2. When `status` returns `{ "session", "remaining": [] }`, report completion to the user and stop.
3. If `remaining` stops decreasing past the probe timeout (`300s`), report the unfinished `remaining` rule IDs to the user and stop.
