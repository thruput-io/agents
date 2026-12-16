import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test as it } from "node:test";
import { z } from "zod";
import {
	ackedProbe,
	ackSentence,
	FailureOutput,
	mainBin,
	prepareSession,
	probeBin,
	probeHandleFor,
	RemainingOutput,
	runBin,
} from "./harness.integration-test.ts";

const RuleListOutput = z.object({
	rules: z.array(z.object({ id: z.string() })),
});
const StatusOutput = z.object({
	remaining: z.array(z.string()),
	posting: z.enum(["pending", "posted", "failed"]),
});

const PostedVerdictsOutput = z.array(
	z.object({
		ruleId: z.string(),
		type: z.enum(["violation", "clean", "N/A"]),
	}),
);

const ALL_PROBES: readonly string[] = [
	"Contracts",
	"Conventions",
	"Dead Code",
	"Domain Model",
	"Failure Handling",
	"Performance",
	"Purpose",
	"Reuse",
	"Test Pyramid",
	"Tests",
	"Toolchain & Environment",
	"Types",
];

const SavedLedger = z.object({
	ruleGroup: z.string(),
	ackedAt: z.number().int().positive(),
	verdicts: z.array(z.record(z.string(), z.any())),
});

const readSavedLedger = (
	sessionDir: string,
	probeName: string,
): z.infer<typeof SavedLedger> => {
	const file = join(sessionDir, probeName, "ledger.json");
	return SavedLedger.parse(JSON.parse(readFileSync(file, "utf8")));
};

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

const statusOf = (token: string): z.infer<typeof StatusOutput> =>
	StatusOutput.parse(JSON.parse(runBin(mainBin, ["status", token]).printed));

const reportPayloadsFor = (
	probe: string,
	ruleIds: readonly string[],
): readonly string[] =>
	ruleIds.map((rule) => JSON.stringify({ probe, rule, verdict: "clean" }));

const allRulePayloads = (
	session: ReturnType<typeof prepareSession>,
): readonly string[] =>
	ALL_PROBES.flatMap((name) => {
		const probe = probeHandleFor(name, session);
		const acked = RemainingOutput.parse(
			JSON.parse(runBin(probeBin, ["ack", probe, ackSentence]).printed),
		);
		return reportPayloadsFor(probe, acked.remaining);
	});

const reportViolation = (
	probe: string,
	rule: string,
): z.infer<typeof RemainingOutput> => {
	const payload = JSON.stringify({
		probe,
		rule,
		anchor: "src/Orders/OrderService.cs:21",
		description: "Swallows Exception and returns null",
	});
	return RemainingOutput.parse(
		JSON.parse(runBin(probeBin, ["report", payload]).printed),
	);
};

it("reporting a C# violation persists ledger on disk and updates main status", () => {
	const { session, probe } = ackedProbe("Failure Handling");
	const before = statusOf(session.sessionToken);
	const [firstRule] = RuleListOutput.parse(
		JSON.parse(runBin(probeBin, ["rules", probe]).printed),
	).rules;
	assert.ok(firstRule !== undefined);
	const reported = reportViolation(probe, firstRule.id);
	const after = statusOf(session.sessionToken);
	const { ruleGroup, verdicts } = readSavedLedger(
		session.sessionDir,
		"Failure Handling",
	);
	assert.deepEqual(
		[
			reported.remaining.includes(firstRule.id),
			reported.status.startsWith("1/8 verdicts, time left : "),
			after.remaining.length,
			after.posting,
			{ ruleGroup, verdicts },
		],
		[
			false,
			true,
			before.remaining.length - 1,
			"pending",
			expectedLedger(firstRule.id),
		],
	);
});

it("reporting a violation on a context line outside the surface is refused with notValid", () => {
	const { probe } = ackedProbe("Failure Handling");
	const [firstRule] = RuleListOutput.parse(
		JSON.parse(runBin(probeBin, ["rules", probe]).printed),
	).rules;
	assert.ok(firstRule !== undefined);
	const offSurface = runBin(probeBin, [
		"report",
		JSON.stringify({
			probe,
			rule: firstRule.id,
			anchor: "src/Orders/OrderService.cs:7",
			description: "Context line cannot be reported on",
		}),
	]);
	const refusal = FailureOutput.parse(JSON.parse(offSurface.printed));

	assert.deepEqual([offSurface.exitCode, refusal.failure], [1, "notValid"]);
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

const submitAllButLast = (payloads: readonly string[]): string => {
	payloads.slice(0, -1).map((payload) => runBin(probeBin, ["report", payload]));
	return z.string().parse(payloads.at(-1));
};

it("final report across all probes posts verdicts to host and transitions status to posted", () => {
	const session = prepareSession();
	const payloads = allRulePayloads(session);
	const finalPayload = submitAllButLast(payloads);
	const beforeFinal = statusOf(session.sessionToken);
	const finalRun = runBin(probeBin, ["report", finalPayload]);
	const [postedLine] = finalRun.complained.split("\n");
	const posted = PostedVerdictsOutput.parse(
		JSON.parse(z.string().parse(postedLine)),
	);
	const afterFinal = statusOf(session.sessionToken);

	assert.deepEqual(
		[
			beforeFinal.posting,
			beforeFinal.remaining.length,
			posted.length,
			finalRun.exitCode,
			RemainingOutput.parse(JSON.parse(finalRun.printed)).remaining,
			afterFinal.remaining,
			afterFinal.posting,
		],
		["pending", 1, payloads.length, 0, [], [], "posted"],
	);
});
