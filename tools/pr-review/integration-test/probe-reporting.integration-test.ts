import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test as it } from "node:test";
import { z } from "zod";
import {
	ackedProbe,
	FailureOutput,
	mainBin,
	probeBin,
	RemainingOutput,
	runBin,
} from "./harness.integration-test.ts";

const RuleListOutput = z.object({
	rules: z.array(z.object({ id: z.string() })),
});

const readSavedLedger = (sessionDir: string, probeName: string): object =>
	JSON.parse(readFileSync(join(sessionDir, probeName, "ledger.json"), "utf8"));

const expectedLedger = (ruleId: string): object => ({
	ruleGroup: "Failure Handling",
	verdicts: [
		{
			ruleId,
			type: "violation",
			description: "Swallows Exception and returns null",
			anchor: { file: "src/Orders/OrderService.cs", line: 21 },
		},
	],
});

const statusOf = (token: string): z.infer<typeof RemainingOutput> =>
	RemainingOutput.parse(JSON.parse(runBin(mainBin, ["status", token]).printed));

it("reporting a C# violation persists ledger on disk and updates main status", () => {
	const { session, probe } = ackedProbe("Failure Handling");
	const before = statusOf(session.sessionToken);
	const [firstRule] = RuleListOutput.parse(
		JSON.parse(runBin(probeBin, ["rules", probe]).printed),
	).rules;
	assert.ok(firstRule !== undefined);
	const payload = JSON.stringify({
		probe,
		rule: firstRule.id,
		anchor: "src/Orders/OrderService.cs:21",
		description: "Swallows Exception and returns null",
	});
	const reported = RemainingOutput.parse(
		JSON.parse(runBin(probeBin, ["report", payload]).printed),
	);
	const after = statusOf(session.sessionToken);

	assert.deepEqual(
		[
			reported.remaining.includes(firstRule.id),
			after.remaining.length,
			readSavedLedger(session.sessionDir, "Failure Handling"),
		],
		[false, before.remaining.length - 1, expectedLedger(firstRule.id)],
	);
});

it("reporting an unassigned rule is refused with not-assigned", () => {
	const { probe } = ackedProbe("Failure Handling");
	const wrong = runBin(probeBin, [
		"report",
		JSON.stringify({ probe, rule: "Stated purpose", verdict: "clean" }),
	]);
	const refusal = FailureOutput.parse(JSON.parse(wrong.printed));

	assert.deepEqual([wrong.exitCode, refusal.failure], [1, "notAssigned"]);
});
