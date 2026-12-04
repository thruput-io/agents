import assert from "node:assert/strict";
import { join } from "node:path";
import { test as it } from "node:test";
import { z } from "zod";
import {
	ackedProbe,
	FailureOutput,
	prepareSession,
	probeBin,
	probeHandleFor,
	runBin,
} from "./harness.integration-test.ts";

const InstructionsOutput = z.object({
	workflow: z.array(z.string()),
	context: z.string(),
	usage: z.array(z.string()),
	request: z.string(),
});
const RulesOutput = z.object({
	rules: z.array(
		z.object({
			id: z.string(),
			group: z.string(),
			parent: z.string(),
		}),
	),
});
const DefineOutput = z.string();
const PageOutput = z.object({
	page: z.number(),
	total: z.number(),
	content: z.string(),
});

it("instructions resolves the probe handle, omits instructions from usage, and gates rules until ack", () => {
	const session = prepareSession();
	const probe = probeHandleFor("failure-handling", session);
	const told = InstructionsOutput.parse(
		JSON.parse(runBin(probeBin, ["instructions", probe]).printed),
	);
	const gated = runBin(probeBin, ["rules", probe]);
	const badAck = runBin(probeBin, ["ack", probe, "I skimmed it"]);

	assert.deepEqual(
		[
			told.usage.some((line) => line.includes("<probe>")),
			told.usage.some((line) => line.startsWith("instructions ")),
			told.usage.some((line) => line.includes(probe)),
			FailureOutput.parse(JSON.parse(gated.printed)).failure,
			badAck.exitCode,
		],
		[false, false, true, "notAcknowledged", 1],
	);
	InstructionsOutput.parse(JSON.parse(badAck.printed));
});

it("an acknowledged probe reads its C# rules and climbs from Rule parent to Principle and Rationale", () => {
	const { probe } = ackedProbe("failure-handling");
	const [firstRule] = RulesOutput.parse(
		JSON.parse(runBin(probeBin, ["rules", probe]).printed),
	).rules;
	assert.ok(firstRule !== undefined);
	const principle = DefineOutput.parse(
		JSON.parse(runBin(probeBin, ["define", probe, firstRule.parent]).printed),
	);
	const header = z.string().parse(principle.split("\n")[0]);
	const rationaleId = header.replace("Parent: ", "");
	const rationale = DefineOutput.parse(
		JSON.parse(runBin(probeBin, ["define", probe, rationaleId]).printed),
	);

	assert.deepEqual(
		[
			firstRule.group,
			principle.startsWith("Parent: "),
			rationale.startsWith("Parent: "),
		],
		["Failure Handling", true, true],
	);
});

it("paging returns 1-based page and total across the changed C# files and steps back with prev", () => {
	const { probe } = ackedProbe("failure-handling");
	const first = PageOutput.parse(
		JSON.parse(runBin(probeBin, ["next", probe]).printed),
	);
	const second = PageOutput.parse(
		JSON.parse(runBin(probeBin, ["next", probe]).printed),
	);
	const back = PageOutput.parse(
		JSON.parse(runBin(probeBin, ["prev", probe]).printed),
	);

	assert.deepEqual(
		[
			first.page,
			first.total,
			first.content.includes("OrderService.cs"),
			second.page,
			second.total,
			second.content.includes("PaymentClient.cs"),
			back.page,
		],
		[1, 2, true, 2, 2, true, 1],
	);
});

it("a repo probe receives its unpacked repository path and repo-specific workflow", () => {
	const session = prepareSession();
	const reuse = probeHandleFor("reuse", session);
	const told = InstructionsOutput.parse(
		JSON.parse(runBin(probeBin, ["instructions", reuse]).printed),
	);

	assert.deepEqual(
		[
			told.context.includes(join(session.sessionDir, "repo")),
			told.workflow.some((step) => step.includes("unpacked repository")),
		],
		[true, true],
	);
});
