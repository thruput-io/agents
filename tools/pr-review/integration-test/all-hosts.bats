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

prepare_payload() {
	jq -nc --arg url "$TARGET_URL" --arg workdir "$1" '{ url: $url, workdir: $workdir }'
}

dispatch_payload() {
	jq -nc \
		--arg session "$1" \
		--arg agent "$2" \
		--arg probe "$PROBE_BIN" \
		'{
			session: $session,
			contextFiles: [],
			spawn: {
				template: [$agent, $probe],
				models: { fast: "f", reasoning: "r" },
				permissions: { "review-tool": ["review-tool"], "repo-read": ["repo-read"], web: ["web"] }
			}
		}'
}

wait_for_posted() {
	local session="$1"
	local remaining=88
	for _ in $(seq 1 60); do
		local status
		status="$(GH_TOKEN="test-token" AZURE_DEVOPS_EXT_PAT="test-pat" node "$MAIN_BIN" status "$session")"
		remaining="$(printf '%s' "$status" | jq '.remaining | length')"
		if [ "$remaining" -eq 0 ]; then
			break
		fi
		sleep 0.5
	done
	[ "$remaining" -eq 0 ]
}

prepare_and_dispatch() {
	local workdir
	workdir="$(mktemp -d "${TMPDIR:-/tmp}/bats-review-XXXXXX")"
	local prep_arg
	prep_arg="$(prepare_payload "$workdir")"
	local prepared
	prepared="$(GH_TOKEN="test-token" AZURE_DEVOPS_EXT_PAT="test-pat" node "$MAIN_BIN" prepare "$prep_arg")"
	local session
	session="$(printf '%s' "$prepared" | jq -r '.session')"
	[ -n "$session" ]
	local disp_arg
	disp_arg="$(dispatch_payload "$session" "$1")"
	local dispatched
	dispatched="$(GH_TOKEN="test-token" AZURE_DEVOPS_EXT_PAT="test-pat" node "$MAIN_BIN" dispatch "$disp_arg")"
	[ "$(printf '%s' "$dispatched" | jq -r '.session')" = "$session" ]
	printf '%s\n' "$session"
}

@test "prepare, dispatch, 12 parallel probes, and status complete end-to-end" {
	local session
	session="$(prepare_and_dispatch "$AGENT_SCRIPT")"

	wait_for_posted "$session"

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
	local prep_arg
	prep_arg="$(prepare_payload "$missing")"

	run env GH_TOKEN="test-token" AZURE_DEVOPS_EXT_PAT="test-pat" \
		node "$MAIN_BIN" prepare "$prep_arg"
	[ "$status" -eq 1 ]
	[ "$(printf '%s' "$output" | jq -r '.failure')" = "workdirFailed" ]
	[ ! -e "$missing" ]
}

@test "stalled probes without ack are terminated and respawned after REVIEW_ACK_TIMEOUT_SECONDS" {
	local session
	session="$(prepare_and_dispatch "$TOOL_DIR/integration-test/stall-once-agent.sh")"

	sleep 1.5
	REVIEW_ACK_TIMEOUT_SECONDS=1 wait_for_posted "$session"
}
