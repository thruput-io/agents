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
- **Do not read or modify review artifacts in `<workdir>`**, and never invoke `<skill>/dist/bin/review-tool-probe.mjs` from the Main Agent.
- **Do not author, alter, or inject instructions into probe subagents**, evaluate rules, or decide verdicts. The tool generates every probe's prompt and pipes it to `stdin`; your `spawn` template must only configure the boxed CLI runtime, isolation flags, model, timeout, and per-permission tool allowlist.
- **Cancel immediately without workarounds** on `alreadyReviewed`, `tooLarge`, `refused`, or an unrecoverable `hostError` — report `failure` (and `details` if present) to the user and stop.

## 1. Prepare and Spawn Probes

1. Authenticate in the environment when required by the host using the operator's governed credential method (`GH_TOKEN` for GitHub; `AZURE_DEVOPS_EXT_PAT` for Azure DevOps).
2. Choose a fresh, empty `<workdir>` (e.g. `<tmp>/pr-review-<id>`) and run:

   ```sh
   rm -rf <workdir>
   node <skill>/dist/bin/review-tool.mjs prepare '<json>'
   ```

   Where `<json>` has the exact shape:

   ```json
   {
     "url": "<pr-url-or-local-repo@base..head>",
     "workdir": "<workdir>",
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

   `review-tool.mjs` launches each probe detached (no shell, `cwd` = `<probe-dir>`, prompt on `stdin`) and expands these placeholders in `template` and `env`:
   - `<model>` — `models.fast` or `models.reasoning` for that probe's tier
   - `<permission>` — standalone array item splices `permissions[p]` for each granted permission; embedded inside a string comma-joins them
   - `<max-time>` — per-probe wall-clock timeout in seconds
   - `<probe-bin>` — resolved path to `review-tool-probe.mjs`
   - `<isolated-dir>` — empty isolated config directory for the probe
   - `<repo-dir>` — unpacked repository directory (`<session>/repo`)
   - `<probe-dir>` — probe working directory (`<session>/<probe>`)

3. **Verified isolated `spawn` templates** (prevent rereading global/repo `AGENTS.md`, `CLAUDE.md`, `OPENCODE.md`, `GEMINI.md`):

   - **Claude Code**:
     ```json
     {
       "template": [
         "claude", "-p", "--model", "<model>",
         "--permission-mode", "dontAsk", "--permission-prompts", "none",
         "--no-session-persistence", "--disable-slash-commands",
         "--setting-sources", "", "--disallowedTools", "mcp__*",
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
   - **OpenCode V2** (replace `<provider>/<model>` with your active provider's fast and reasoning models from your model prompt or `opencode models`, and `<xdg-data-home>` with `${XDG_DATA_HOME:-$HOME/.local/share}` so provider credentials remain available while `HOME` is isolated):
     ```json
     {
       "template": ["opencode", "run", "--standalone", "--archived", "--auto", "--agent", "boxed", "-m", "<model>"],
       "env": {
         "HOME": "<isolated-dir>",
         "XDG_CONFIG_HOME": "<isolated-dir>",
         "XDG_DATA_HOME": "<xdg-data-home>",
         "OPENCODE_CONFIG_DIR": "<isolated-dir>",
         "OPENCODE_DISABLE_PROJECT_CONFIG": "1",
         "OPENCODE_DISABLE_CLAUDE_CODE": "1",
         "OPENCODE_DB": ":memory:",
         "OPENCODE_CONFIG_CONTENT": "{\"agents\":{\"boxed\":{\"mode\":\"primary\",\"permissions\":[{\"action\":\"*\",\"resource\":\"*\",\"effect\":\"deny\"},<permission>]}},\"policies\":[{\"action\":\"mcp.use\",\"resource\":\"*\",\"effect\":\"deny\"},{\"action\":\"skill.use\",\"resource\":\"*\",\"effect\":\"deny\"},{\"action\":\"plugin.use\",\"resource\":\"*\",\"effect\":\"deny\"}]}"
       },
       "models": { "fast": "<provider>/<fast-model>", "reasoning": "<provider>/<reasoning-model>" },
       "permissions": {
         "review-tool": ["{\"action\":\"shell\",\"resource\":\"node <probe-bin> *\",\"effect\":\"allow\"}"],
         "repo-read": ["{\"action\":\"external_directory\",\"resource\":\"<repo-dir>\",\"effect\":\"allow\"}", "{\"action\":\"external_directory\",\"resource\":\"<repo-dir>/**\",\"effect\":\"allow\"}", "{\"action\":\"read\",\"resource\":\"*\",\"effect\":\"allow\"}", "{\"action\":\"grep\",\"resource\":\"*\",\"effect\":\"allow\"}", "{\"action\":\"glob\",\"resource\":\"*\",\"effect\":\"allow\"}", "{\"action\":\"read\",\"resource\":\"**/AGENTS.md\",\"effect\":\"deny\"}", "{\"action\":\"read\",\"resource\":\"**/CLAUDE.md\",\"effect\":\"deny\"}"],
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
         "COPILOT_AUTO_UPDATE": "false",
         "COPILOT_CUSTOM_INSTRUCTIONS_DIRS": ""
       },
       "models": { "fast": "auto", "reasoning": "auto" },
       "permissions": {
         "review-tool": ["shell(node <probe-bin>:*)"],
         "repo-read": ["read(<repo-dir>)"],
         "web": ["url(*)"]
       }
     }
     ```
   - **Gemini CLI**:
     ```json
     {
       "template": ["gemini", "-p", "", "-m", "<model>", "--approval-mode", "default", "-e", ""],
       "env": { "GEMINI_CLI_HOME": "<isolated-dir>" },
       "models": { "fast": "flash", "reasoning": "pro" },
       "permissions": { "review-tool": [], "repo-read": [], "web": [] }
     }
     ```

4. Handle the JSON line printed by `prepare`:
   - **Exit `0` (`{ "session", "remaining", "posting": "pending" }`)**: Save `<session>` and proceed to Step 2.
   - **Exit `1` (`{ "failure", "details"? }`)**:
     - `notValid` or `workdirFailed` or `notStarted`: fix the input / spawn template per `details` and re-run `prepare`.
     - `alreadyReviewed`, `tooLarge`, `refused`, `unknownFormat`, `hostError`: report `failure` and `details` to the user and stop immediately.

## 2. Monitor Until Posted

Subagents judge every assigned rule and report via `review-tool-probe.mjs report`. When the final rule across all probes is reported, the tool automatically posts the review to the host and terminates each finished probe.

1. Check progress periodically with:

   ```sh
   node <skill>/dist/bin/review-tool.mjs status <session>
   ```

2. When `status` returns `{ "session", "remaining": [], "posting": "posted" }`, report completion to the user and stop.
3. If `remaining` stops decreasing past the probe timeout (`300s`), report the unfinished `remaining` rule IDs to the user and stop.
