import assert from "node:assert/strict";
import { test as it } from "node:test";
import { z } from "zod";
import {
	ackedProbe,
	ackSentence,
	FailureOutput,
	mainBin,
	prepareSession,
	probeHandleFor,
	RemainingOutput,
	runBin,
	runProbe,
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

const statusOf = (token: string): z.infer<typeof StatusOutput> =>
	StatusOutput.parse(JSON.parse(runBin(mainBin, ["status", token]).printed));

const reportCallsFor = (
	probe: string,
	ruleIds: readonly string[],
): readonly (readonly [string, string])[] =>
	ruleIds.map((rule) => [probe, JSON.stringify({ rule, verdict: "clean" })]);

const allRuleCalls = (
	session: ReturnType<typeof prepareSession>,
): readonly (readonly [string, string])[] =>
	ALL_PROBES.flatMap((name) => {
		const probe = probeHandleFor(name, session);
		const acked = RemainingOutput.parse(
			JSON.parse(runProbe(probe, ["ack", ackSentence]).printed),
		);
		return reportCallsFor(probe, acked.remaining);
	});

const reportViolation = (
	probe: string,
	rule: string,
): z.infer<typeof RemainingOutput> => {
	const payload = JSON.stringify({
		rule,
		anchor: "src/Orders/OrderService.cs:21",
		description: "Swallows Exception and returns null",
	});
	return RemainingOutput.parse(
		JSON.parse(runProbe(probe, ["report", payload]).printed),
	);
};

it("reporting a C# violation persists ledger on disk and updates main status", () => {
	const { session, probe } = ackedProbe("Failure Handling");
	const before = statusOf(session.sessionToken);
	const [firstRule] = RuleListOutput.parse(
		JSON.parse(runProbe(probe, ["rules"]).printed),
	).rules;
	assert.ok(firstRule !== undefined);
	const reported = reportViolation(probe, firstRule.id);
	const after = statusOf(session.sessionToken);
	assert.deepEqual(
		[
			reported.remaining.includes(firstRule.id),
			reported.status.startsWith("1/8 verdicts, time left : "),
			after.remaining.length,
			after.posting,
		],
		[false, true, before.remaining.length - 1, "pending"],
	);
});

it("reporting a violation on a context line outside the surface is refused with notValid", () => {
	const { probe } = ackedProbe("Failure Handling");
	const [firstRule] = RuleListOutput.parse(
		JSON.parse(runProbe(probe, ["rules"]).printed),
	).rules;
	assert.ok(firstRule !== undefined);
	const offSurface = runProbe(probe, [
		"report",
		JSON.stringify({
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
	const wrong = runProbe(probe, [
		"report",
		JSON.stringify({ rule: "Stated purpose", verdict: "clean" }),
	]);
	const refusal = FailureOutput.parse(JSON.parse(wrong.printed));

	assert.deepEqual([wrong.exitCode, refusal.failure], [1, "notAssigned"]);
});

const submitAllButLast = (
	calls: readonly (readonly [string, string])[],
): readonly [string, string] => {
	calls
		.slice(0, -1)
		.map(([probe, payload]) => runProbe(probe, ["report", payload]));
	return z.tuple([z.string(), z.string()]).parse(calls.at(-1));
};

it("final report across all probes posts verdicts to host and transitions status to posted", () => {
	const session = prepareSession();
	const calls = allRuleCalls(session);
	const [lastProbe, lastPayload] = submitAllButLast(calls);
	const beforeFinal = statusOf(session.sessionToken);
	const finalRun = runProbe(lastProbe, ["report", lastPayload]);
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
		["pending", 1, calls.length, 0, [], [], "posted"],
	);
});
