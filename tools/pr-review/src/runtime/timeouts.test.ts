import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { DirectoryPath } from "../domain/directory-path.ts";
import { AgentFactory } from "./agent-factory.ts";
import { resolveTimeouts } from "./timeouts.ts";

const MAX_TIME_SECONDS = 300;
const EXPECTED_ACK_MS = 5000;
const EXPECTED_EXEC_MS = 10_000;

it("resolveTimeouts parses positive overrides and reconciler runs cleanly", async () => {
	const custom = resolveTimeouts(MAX_TIME_SECONDS, {
		ackSeconds: "5",
		maxSeconds: "10",
	});
	const fallback = resolveTimeouts(MAX_TIME_SECONDS, {
		ackSeconds: "bad",
		maxSeconds: "-1",
	});
	const emptyDir = Effect.runSync(DirectoryPath.from("/work/s"));
	await Effect.runPromise(
		AgentFactory.reconciler({ ackSeconds: "5", maxSeconds: "10" }).reconcile(
			emptyDir,
			["Contracts"],
			MAX_TIME_SECONDS,
		),
	);

	assert.deepEqual(
		[custom.ackTimeoutMs, custom.execTimeoutMs, emptyDir.format((r) => r)],
		[EXPECTED_ACK_MS, EXPECTED_EXEC_MS, "/work/s"],
	);
	assert.equal(fallback.ackTimeoutMs > 0, true);
	assert.equal(fallback.execTimeoutMs > 0, true);
});
