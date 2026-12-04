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

const readSavedRecordings = (
	sessionDir: string,
	probe: string,
): readonly object[] =>
	readFileSync(join(sessionDir, "ledger", `${probe}.jsonl`), "utf8")
		.trimEnd()
		.split("\n")
		.map((line: string): object => JSON.parse(line));

const expectedRecordings = (probe: string, rule: string): readonly object[] => [
	{ probe, recorded: { acknowledged: true } },
	{
		probe,
		recorded: {
			verdict: {
				rule,
				anchor: "src/Orders/OrderService.cs:21",
				description: "Swallows Exception and returns null",
			},
		},
	},
];

const statusOf = (token: string): z.infer<typeof RemainingOutput> =>
	RemainingOutput.parse(JSON.parse(runBin(mainBin, ["status", token]).printed));

it("reporting a C# violation persists ledger on disk and updates main status", () => {
	const { session, probe } = ackedProbe("failure-handling");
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
			readSavedRecordings(session.sessionDir, probe),
		],
		[
			false,
			before.remaining.length - 1,
			expectedRecordings(probe, firstRule.id),
		],
	);
});

it("reporting an unassigned rule is refused with not-assigned", () => {
	const { probe } = ackedProbe("failure-handling");
	const wrong = runBin(probeBin, [
		"report",
		JSON.stringify({ probe, rule: "Stated purpose", verdict: "clean" }),
	]);
	const refusal = FailureOutput.parse(JSON.parse(wrong.printed));

	assert.deepEqual([wrong.exitCode, refusal.failure], [1, "notAssigned"]);
});
