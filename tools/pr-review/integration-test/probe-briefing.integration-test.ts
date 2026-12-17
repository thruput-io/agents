import assert from "node:assert/strict";
import { join } from "node:path";
import { test as it } from "node:test";
import { z } from "zod";
import {
	ackedProbe,
	FailureOutput,
	prepareSession,
	probeHandleFor,
	runProbe,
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
const FragmentOutput = z.xor([
	z.object({
		kind: z.literal("surface"),
		side: z.literal("head"),
		lines: z.array(
			z.object({ idToReportViolationOn: z.string(), text: z.string() }),
		),
	}),
	z.object({
		kind: z.literal("context"),
		lines: z.array(z.string()),
	}),
]);
const PageOutput = z.object({
	page: z.number(),
	total: z.number(),
	path: z.string(),
	fragments: z.array(FragmentOutput),
});

it("instructions uses REVIEW_PROBE without exposing the handle, omits instructions from usage, and gates rules until ack", () => {
	const session = prepareSession();
	const probe = probeHandleFor("Failure Handling", session);
	const told = InstructionsOutput.parse(
		JSON.parse(runProbe(probe, ["instructions"]).printed),
	);
	const gated = runProbe(probe, ["rules"]);
	const badAck = runProbe(probe, ["ack", "I skimmed it"]);

	assert.deepEqual(
		[
			told.usage.some((line) => line.includes("<probe>")),
			told.usage.some((line) => line.startsWith("instructions:")),
			told.usage.some((line) => line.includes(probe)),
			FailureOutput.parse(JSON.parse(gated.printed)).failure,
			badAck.exitCode,
		],
		[false, false, false, "notAcknowledged", 1],
	);
	InstructionsOutput.parse(JSON.parse(badAck.printed));
});

const parentOf = (text: string): string =>
	z.string().parse(text.split("\n")[0]).replace("Parent: ", "");

it("an acknowledged probe climbs the full governance corpus from Rule through Principle, Rationale, Axiom, and Value", () => {
	const { probe } = ackedProbe("Failure Handling");
	const [firstRule] = RulesOutput.parse(
		JSON.parse(runProbe(probe, ["rules"]).printed),
	).rules;
	assert.ok(firstRule !== undefined);
	const principle = DefineOutput.parse(
		JSON.parse(runProbe(probe, ["define", firstRule.parent]).printed),
	);
	const rationale = DefineOutput.parse(
		JSON.parse(runProbe(probe, ["define", parentOf(principle)]).printed),
	);
	const axiom = DefineOutput.parse(
		JSON.parse(runProbe(probe, ["define", parentOf(rationale)]).printed),
	);
	const value = DefineOutput.parse(
		JSON.parse(runProbe(probe, ["define", parentOf(axiom)]).printed),
	);

	assert.deepEqual(
		[
			firstRule.group,
			principle.startsWith("Parent: "),
			rationale.startsWith("Parent: "),
			axiom.startsWith("Parent: "),
			value.length > 0,
		],
		["Failure Handling", true, true, true, true],
	);
});

const TOTAL_SURFACE_FILES = 2;

const askPage = (
	probe: string,
	page: number,
): readonly [number, number, string] => {
	const parsed = PageOutput.parse(
		JSON.parse(runProbe(probe, ["page", String(page)]).printed),
	);

	return [parsed.page, parsed.total, parsed.path];
};

it("page answers the asked 1-based page and the total across the surface C# files", () => {
	const { probe } = ackedProbe("Failure Handling");

	assert.deepEqual(
		[askPage(probe, 1), askPage(probe, TOTAL_SURFACE_FILES)],
		[
			[1, TOTAL_SURFACE_FILES, "src/Orders/OrderService.cs"],
			[TOTAL_SURFACE_FILES, TOTAL_SURFACE_FILES, "src/Orders/PaymentClient.cs"],
		],
	);
});

it("a repo probe receives its unpacked repository path and repo-specific workflow", () => {
	const session = prepareSession();
	const reuse = probeHandleFor("Reuse", session);
	const told = InstructionsOutput.parse(
		JSON.parse(runProbe(reuse, ["instructions"]).printed),
	);

	assert.deepEqual(
		[
			told.context.includes(join(session.sessionDir, "repo")),
			told.workflow.some((step) => step.includes("websearch")),
		],
		[true, true],
	);
});
