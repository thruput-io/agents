import assert from "node:assert/strict";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test as it } from "node:test";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import {
	ackedProbe,
	ackSentence,
	FailureOutput,
	mainBin,
	preparePayload,
	prepareSession,
	probeHandleFor,
	RemainingOutput,
	runBin,
	runProbe,
	stubAgentBin,
} from "./harness.integration-test.ts";

const firstReviewUrl = `${resolve(dirname(fileURLToPath(import.meta.url)), "../../../build/pr-review-fixture/served/first-review.git")}@main..first-review`;

const failureOf = (printed: string): string =>
	FailureOutput.parse(JSON.parse(printed)).failure;

const StatusOutput = z.object({
	session: z.string(),
	remaining: z.array(z.string()),
	posting: z.enum(["pending", "posted", "failed"]),
});

const InstructionsOutput = z.object({
	workflow: z.array(z.string()),
	context: z.string(),
	usage: z.array(z.string()),
	request: z.string(),
});

it("prepare fails with workdirFailed without creating a nonexistent workdir", () => {
	const root = mkdtempSync(join(tmpdir(), "integration-missing-"));
	const missingDir = join(root, "does-not-exist");
	const payload = preparePayload(firstReviewUrl, missingDir, stubAgentBin());
	const result = runBin(mainBin, ["prepare", payload]);
	assert.deepEqual(
		[result.exitCode, failureOf(result.printed), existsSync(missingDir)],
		[1, "workdirFailed", false],
	);
});

it("ack with wrong sentence returns instructions, and unacknowledged page/report fail with notAcknowledged", () => {
	const session = prepareSession();
	const probe = probeHandleFor("Failure Handling", session);
	const badAck = runProbe(probe, ["ack", "wrong sentence"]);
	const unackedPage = runProbe(probe, ["page", "1"]);
	const unackedReport = runProbe(probe, [
		"report",
		JSON.stringify({ rule: "No silent catch", verdict: "clean" }),
	]);
	const instructions = InstructionsOutput.parse(JSON.parse(badAck.printed));
	assert.deepEqual(
		[
			badAck.exitCode,
			instructions.workflow.length > 0,
			unackedPage.exitCode,
			failureOf(unackedPage.printed),
			unackedReport.exitCode,
			failureOf(unackedReport.printed),
		],
		[1, true, 1, "notAcknowledged", 1, "notAcknowledged"],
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
