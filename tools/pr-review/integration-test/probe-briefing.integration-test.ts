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
const SurfaceLineOutput = z.xor([
	z.object({ kind: z.literal("added"), anchor: z.string(), text: z.string() }),
	z.object({
		kind: z.literal("removed"),
		anchor: z.string(),
		text: z.string(),
	}),
	z.object({
		kind: z.literal("context"),
		baseAnchor: z.string(),
		headAnchor: z.string(),
		text: z.string(),
	}),
]);
const PageOutput = z.object({
	page: z.number(),
	total: z.number(),
	path: z.string(),
	hunks: z.array(z.object({ lines: z.array(SurfaceLineOutput) })),
});

it("instructions resolves the probe handle, omits instructions from usage, and gates rules until ack", () => {
	const session = prepareSession();
	const probe = probeHandleFor("Failure Handling", session);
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
	const { probe } = ackedProbe("Failure Handling");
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

const TOTAL_CHANGED_FILES = 3;

const askPage = (
	probe: string,
	page: number,
): readonly [number, number, string] => {
	const parsed = PageOutput.parse(
		JSON.parse(runBin(probeBin, ["page", probe, String(page)]).printed),
	);

	return [parsed.page, parsed.total, parsed.path];
};

it("page answers the asked 1-based page and the total across the changed C# files", () => {
	const { probe } = ackedProbe("Failure Handling");

	assert.deepEqual(
		[askPage(probe, 1), askPage(probe, 2), askPage(probe, TOTAL_CHANGED_FILES)],
		[
			[1, TOTAL_CHANGED_FILES, "src/Orders/LegacyHelper.cs"],
			[2, TOTAL_CHANGED_FILES, "src/Orders/OrderService.cs"],
			[TOTAL_CHANGED_FILES, TOTAL_CHANGED_FILES, "src/Orders/PaymentClient.cs"],
		],
	);
});

it("a repo probe receives its unpacked repository path and repo-specific workflow", () => {
	const session = prepareSession();
	const reuse = probeHandleFor("Reuse", session);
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
