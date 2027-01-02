import assert from "node:assert/strict";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { z } from "zod";
import {
	ackedProbe,
	ackSentence,
	FailureOutput,
	InstructionsOutput,
	mainBin,
	preparePayload,
	prepareSession,
	probeHandleFor,
	RemainingOutput,
	runBin,
	runProbe,
	served,
} from "./harness.integration-test.ts";

const failureOf = (printed: string): string =>
	FailureOutput.parse(JSON.parse(printed)).failure;

const StatusOutput = z.object({
	session: z.string(),
	remaining: z.array(z.string()),
});

it("prepare fails with workdirFailed without creating a nonexistent workdir", () => {
	const root = mkdtempSync(join(tmpdir(), "integration-missing-"));
	const missingDir = join(root, "does-not-exist");
	const payload = preparePayload(served, missingDir);
	const result = runBin(mainBin, ["prepare", payload]);
	assert.deepEqual(
		[result.exitCode, failureOf(result.printed), existsSync(missingDir)],
		[1, "workdirFailed", false],
	);
});

const ACK_USAGE_PREFIX = /^ack "<acknowledgement>":/u;
const EXPECTED_BAD_ACK_REQUEST = [
	"Acknowledgement rejected: the argument sent to ack did not match the required sentence.",
	"Pass the exact sentence verbatim as a single quoted argument to ack.",
	`Send this exact plain-text sentence (with no trailing period) to ack: ${ackSentence}`,
].join(" ");

it("ack with wrong sentence returns clear rejection message, and page/report are not gated", () => {
	const probe = probeHandleFor("Failure Handling", prepareSession());
	const badAck = runProbe(probe, ["ack", "wrong sentence"]);
	const instructions = InstructionsOutput.parse(JSON.parse(badAck.printed));
	const lastUsage = z.string().parse(instructions.usage.at(-1));
	const report = runProbe(probe, [
		"report",
		JSON.stringify({ rule: "No silent catch", verdict: "clean" }),
	]);
	assert.deepEqual(
		[
			badAck.exitCode,
			ACK_USAGE_PREFIX.test(z.string().parse(instructions.usage[0])),
			instructions.workflow.some((step) =>
				step.includes(
					"First, before calling any other command or tool, call ack",
				),
			),
			z.string().parse(instructions.workflow.at(-1)).includes("report"),
			lastUsage.includes('"verdict":"violation"'),
			lastUsage.includes('"anchor":{"file":"<path>","line":<line>}'),
			instructions.request,
			runProbe(probe, ["page", "1"]).exitCode,
			report.exitCode,
		],
		[1, true, true, true, true, true, EXPECTED_BAD_ACK_REQUEST, 0, 0],
	);
});

it("define fails with notDefined, page fails with noPage out of bounds, and report rejects invalid JSON", () => {
	const { probe } = ackedProbe("Failure Handling");
	const missingTerm = runProbe(probe, ["define", "NonexistentTermXYZ"]);
	const outOfBounds = runProbe(probe, ["page", "999"]);
	const badJson = runProbe(probe, ["report", "{not-json"]);
	assert.deepEqual(
		[
			missingTerm.exitCode,
			failureOf(missingTerm.printed),
			outOfBounds.exitCode,
			failureOf(outOfBounds.printed),
			badJson.exitCode,
			failureOf(badJson.printed),
		],
		[1, "notDefined", 1, "noPage", 1, "notValid"],
	);
});

const ackRemaining = (probe: string): readonly string[] => {
	const ack = runProbe(probe, ["ack", ackSentence]);
	return RemainingOutput.parse(JSON.parse(ack.printed)).remaining;
};

it("concurrent probe reports across different probes preserve all verdicts in status", () => {
	const { session, probe: probeA } = ackedProbe("Failure Handling");
	const probeB = probeHandleFor("Purpose", session);
	const [ruleA] = ackRemaining(probeA);
	const [ruleB] = ackRemaining(probeB);
	assert.ok(ruleA !== undefined && ruleB !== undefined);
	const resA = runProbe(probeA, [
		"report",
		JSON.stringify({ rule: ruleA, verdict: "clean" }),
	]);
	const resB = runProbe(probeB, [
		"report",
		JSON.stringify({ rule: ruleB, verdict: "clean" }),
	]);
	const status = StatusOutput.parse(
		JSON.parse(runBin(mainBin, ["status", session.sessionToken]).printed),
	);
	assert.deepEqual(
		[
			resA.exitCode,
			resB.exitCode,
			status.remaining.includes(ruleA),
			status.remaining.includes(ruleB),
		],
		[0, 0, false, false],
	);
});
