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

const readSavedProbe = (
	sessionDir: string,
	probe: string,
): {
	readonly progress: {
		readonly acknowledged: boolean;
		readonly ledger: object[];
	};
} =>
	JSON.parse(
		readFileSync(join(sessionDir, "ledger", `probe-${probe}.json`), "utf8"),
	);

it("reporting a C# violation persists ledger on disk and updates main status", () => {
	const { session, probe } = ackedProbe("failure-handling");
	const before = RemainingOutput.parse(
		JSON.parse(runBin(mainBin, ["status", session.sessionToken]).printed),
	);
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
	const after = RemainingOutput.parse(
		JSON.parse(runBin(mainBin, ["status", session.sessionToken]).printed),
	);
	const saved = readSavedProbe(session.sessionDir, probe);

	assert.deepEqual(
		[
			reported.remaining.includes(firstRule.id),
			after.remaining.length,
			saved.progress.acknowledged,
			saved.progress.ledger.length,
		],
		[false, before.remaining.length - 1, true, 1],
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
