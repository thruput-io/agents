#!/usr/bin/env bats

setup_file() {
	export PROJECT_ROOT="${PROJECT_ROOT:-$(git rev-parse --show-toplevel)}"
	export TOOL_DIR="$PROJECT_ROOT/tools/pr-review"
	export MAIN_BIN="$PROJECT_ROOT/skills/pr-review/dist/bin/review-tool.mjs"
	export PROBE_BIN="$PROJECT_ROOT/skills/pr-review/dist/bin/review-tool-probe.mjs"
	export AGENT_SCRIPT="$TOOL_DIR/integration-test/probe-agent.sh"
	export FIXTURE_DIR="$PROJECT_ROOT/build/pr-review-fixture"
	export MOCK_PORT=8617
	export GITHUB_API_URL="http://127.0.0.1:$MOCK_PORT"
	export AZURE_DEVOPS_API_URL="http://127.0.0.1:$MOCK_PORT"
	export TARGET_URL="${TARGET_URL:?TARGET_URL must be set}"

	"$TOOL_DIR/mock-server/build-fixture.sh" "$FIXTURE_DIR"
	node "$TOOL_DIR/mock-server/serve.ts" "$FIXTURE_DIR/served" "$MOCK_PORT" >/dev/null 2>&1 &
	export MOCK_PID=$!
	sleep 1
}

teardown_file() {
	if [ -n "${MOCK_PID:-}" ]; then
		kill "$MOCK_PID" 2>/dev/null || true
	fi
}

@test "prepare, 12 parallel probes, and status complete end-to-end" {
	local workdir
	workdir="$(mktemp -d "${TMPDIR:-/tmp}/bats-review-XXXXXX")"

	local payload
	payload="$(jq -nc \
		--arg url "$TARGET_URL" \
		--arg workdir "$workdir" \
		--arg agent "$AGENT_SCRIPT" \
		--arg probe "$PROBE_BIN" \
		'{
			url: $url,
			workdir: $workdir,
			spawn: {
				template: [$agent, $probe],
				models: { fast: "f", reasoning: "r" },
				permissions: { "review-tool": ["review-tool"], "repo-read": ["repo-read"], web: ["web"] }
			}
		}')"

	local prepared
	prepared="$(GH_TOKEN="test-token" AZURE_DEVOPS_EXT_PAT="test-pat" node "$MAIN_BIN" prepare "$payload")"
	local session
	session="$(printf '%s' "$prepared" | jq -r '.session')"
	[ -n "$session" ]

	local remaining=88
	local posting="pending"
	for _ in $(seq 1 60); do
		local status
		status="$(GH_TOKEN="test-token" AZURE_DEVOPS_EXT_PAT="test-pat" node "$MAIN_BIN" status "$session")"
		remaining="$(printf '%s' "$status" | jq '.remaining | length')"
		posting="$(printf '%s' "$status" | jq -r '.posting')"
		if [ "$remaining" -eq 0 ] && [ "$posting" = "posted" ]; then
			break
		fi
		sleep 0.5
	done

	[ "$remaining" -eq 0 ]
	[ "$posting" = "posted" ]

	if [ -n "${EXPECT_INVOCATIONS_JQ:-}" ]; then
		local calls
		calls="$(curl -sS "http://127.0.0.1:$MOCK_PORT/_invocations")"
		printf '%s' "$calls" | jq -e "$EXPECT_INVOCATIONS_JQ" >/dev/null
	fi
}

@test "prepare fails with workdirFailed without creating a missing workdir" {
	local root
	root="$(mktemp -d "${TMPDIR:-/tmp}/bats-missing-XXXXXX")"
	local missing="$root/does-not-exist"

	local payload
	payload="$(jq -nc \
		--arg url "$TARGET_URL" \
		--arg workdir "$missing" \
		--arg agent "$AGENT_SCRIPT" \
		--arg probe "$PROBE_BIN" \
		'{
			url: $url,
			workdir: $workdir,
			spawn: {
				template: [$agent, $probe],
				models: { fast: "f", reasoning: "r" },
				permissions: { "review-tool": ["review-tool"], "repo-read": ["repo-read"], web: ["web"] }
			}
		}')"

	run env GH_TOKEN="test-token" AZURE_DEVOPS_EXT_PAT="test-pat" node "$MAIN_BIN" prepare "$payload"
	[ "$status" -eq 1 ]
	[ "$(printf '%s' "$output" | jq -r '.failure')" = "workdirFailed" ]
	[ ! -e "$missing" ]
}

@test "stalled probes without ack are terminated and respawned after REVIEW_ACK_TIMEOUT_SECONDS" {
	local workdir
	workdir="$(mktemp -d "${TMPDIR:-/tmp}/bats-timeout-XXXXXX")"
	local stall_agent="$TOOL_DIR/integration-test/stall-once-agent.sh"

	local payload
	payload="$(jq -nc \
		--arg url "$TARGET_URL" \
		--arg workdir "$workdir" \
		--arg agent "$stall_agent" \
		--arg probe "$PROBE_BIN" \
		'{
			url: $url,
			workdir: $workdir,
			spawn: {
				template: [$agent, $probe],
				models: { fast: "f", reasoning: "r" },
				permissions: { "review-tool": ["review-tool"], "repo-read": ["repo-read"], web: ["web"] }
			}
		}')"

	local prepared
	prepared="$(GH_TOKEN="test-token" AZURE_DEVOPS_EXT_PAT="test-pat" node "$MAIN_BIN" prepare "$payload")"
	local session
	session="$(printf '%s' "$prepared" | jq -r '.session')"
	[ -n "$session" ]

	sleep 1.5

	local remaining=88
	local posting="pending"
	for _ in $(seq 1 60); do
		local status
		status="$(REVIEW_ACK_TIMEOUT_SECONDS=1 GH_TOKEN="test-token" AZURE_DEVOPS_EXT_PAT="test-pat" node "$MAIN_BIN" status "$session")"
		remaining="$(printf '%s' "$status" | jq '.remaining | length')"
		posting="$(printf '%s' "$status" | jq -r '.posting')"
		if [ "$remaining" -eq 0 ] && [ "$posting" = "posted" ]; then
			break
		fi
		sleep 0.5
	done

	[ "$remaining" -eq 0 ]
	[ "$posting" = "posted" ]
}
