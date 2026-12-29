import assert from "node:assert/strict";
import { test as it } from "node:test";
import { z } from "zod";
import {
	ackSentence,
	dispatchPayload,
	FailureOutput,
	InstructionsOutput,
	mainBin,
	prepareSession,
	probeHandleFor,
	RemainingOutput,
	runBin,
	runProbe,
	stubAgentBin,
} from "./harness.integration-test.ts";

const ContextOutput = z.object({
	files: z.array(
		z.object({
			path: z.string(),
			lines: z.array(z.string()),
		}),
	),
});

const CONTEXT_USAGE =
	"context: answers the collected call-site and verification-code files as { files }.";
const CALLER_TEST_FILE = "tests/Orders/OrderServiceTests.cs";
const EXPECTED_CALLER_LINES = [
	"namespace Orders.Tests;",
	"",
	"public sealed class OrderServiceTests",
	"{",
	'    public string Run(OrderService svc) => svc.Summarize("1");',
	"}",
];

const reportViolationOn = (probe: string, file: string): string => {
	const offSurface = runProbe(probe, [
		"report",
		JSON.stringify({
			rule: "No silent catch",
			verdict: "violation",
			anchor: { file, line: 1 },
			description: "Off-surface anchor attempt.",
		}),
	]);
	return FailureOutput.parse(JSON.parse(offSurface.printed)).failure;
};

const readContextFor = (probe: string): z.infer<typeof ContextOutput> => {
	RemainingOutput.parse(
		JSON.parse(runProbe(probe, ["ack", ackSentence]).printed),
	);
	return ContextOutput.parse(JSON.parse(runProbe(probe, ["context"]).printed));
};

it("dispatch persists collected contextFiles and rejects violation anchors on context-only files", () => {
	const session = prepareSession();
	const dispatched = runBin(mainBin, [
		"dispatch",
		dispatchPayload(session.sessionToken, [CALLER_TEST_FILE], stubAgentBin()),
	]);
	const probe = probeHandleFor("Failure Handling", session);
	const told = InstructionsOutput.parse(
		JSON.parse(runProbe(probe, ["instructions"]).printed),
	);
	const parsed = readContextFor(probe);

	assert.deepEqual(
		[
			dispatched.exitCode,
			told.usage.includes(CONTEXT_USAGE),
			parsed.files,
			reportViolationOn(probe, CALLER_TEST_FILE),
		],
		[
			0,
			true,
			[{ path: CALLER_TEST_FILE, lines: EXPECTED_CALLER_LINES }],
			"notValid",
		],
	);
});

it("context command fails with notValid when given an invalid probe handle", () => {
	const bad = runProbe("not-valid-handle", ["context"]);
	const parsed = FailureOutput.parse(JSON.parse(bad.printed));

	assert.deepEqual([bad.exitCode, parsed.failure], [1, "notValid"]);
});
