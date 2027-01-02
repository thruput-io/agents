import assert from "node:assert/strict";
import { join } from "node:path";
import { test as it } from "node:test";
import { z } from "zod";
import {
	ackedProbe,
	InstructionsOutput,
	prepareSession,
	probeHandleFor,
	runProbe,
} from "./harness.integration-test.ts";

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
const SurfaceLineOutput = z.object({
	idToReportViolationOn: z.string(),
	text: z.string(),
});
const FragmentOutput = z.xor([
	z.object({
		kind: z.literal("surface"),
		side: z.literal("head"),
		lines: z.array(SurfaceLineOutput).min(1),
	}),
	z.object({
		kind: z.literal("context"),
		lines: z.array(z.string()).min(1),
	}),
]);
const PageOutput = z.object({
	page: z.number(),
	total: z.number(),
	path: z.string(),
	fragments: z.array(FragmentOutput).min(1),
});

type SurfaceLine = z.infer<typeof SurfaceLineOutput>;
type Fragment = z.infer<typeof FragmentOutput>;

it("instructions hides the handle, omits instructions from usage, and does not gate rules", () => {
	const probe = probeHandleFor("Failure Handling", prepareSession());
	const told = InstructionsOutput.parse(
		JSON.parse(runProbe(probe, ["instructions"]).printed),
	);
	const badAck = runProbe(probe, ["ack", "I skimmed it"]);
	assert.deepEqual(
		[
			told.usage.some((line) => line.includes("<probe>")),
			told.usage.some((line) => line.startsWith("instructions:")),
			told.usage.some((line) => line.includes(probe)),
			runProbe(probe, ["rules"]).exitCode,
			badAck.exitCode,
			InstructionsOutput.parse(JSON.parse(badAck.printed)),
		],
		[
			false,
			false,
			false,
			0,
			1,
			{
				...told,
				request: `Acknowledgement rejected: the argument sent to ack did not match the required sentence. Pass the exact sentence verbatim as a single quoted argument to ack. ${told.request}`,
			},
		],
	);
});

const parentOf = (text: string): string =>
	z.string().parse(text.split("\n")[0]).replace("Parent: ", "");

it("acknowledged probe climbs from Rule through Principle, Rationale, Axiom, and Value", () => {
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
const ORDER_SERVICE_PATH = "src/Orders/OrderService.cs";
const ORDER_SERVICE_LINE_ID = /^src\/Orders\/OrderService\.cs:[1-9][0-9]*$/u;

const readPage = (probe: string, page: number): z.infer<typeof PageOutput> =>
	PageOutput.parse(JSON.parse(runProbe(probe, ["page", String(page)]).printed));

const askPage = (
	probe: string,
	page: number,
): readonly [number, number, string] => {
	const parsed = readPage(probe, page);

	return [parsed.page, parsed.total, parsed.path];
};

const hasHeadSurfaceFragment = (fragments: readonly Fragment[]): boolean =>
	fragments
		.filter((fragment) => fragment.kind === "surface")
		.some((fragment) => fragment.side === "head");

const actualSurfaceLineIds = (
	fragments: readonly Fragment[],
): readonly string[] =>
	fragments
		.filter((fragment) => fragment.kind === "surface")
		.flatMap((fragment) => fragment.lines)
		.map((line) => line.idToReportViolationOn);

const expectedSurfaceLineIds = (
	path: string,
	fragments: readonly Fragment[],
): readonly string[] =>
	fragments
		.flatMap((fragment): readonly (SurfaceLine | string)[] => fragment.lines)
		.map((entry, index) => ({ entry, id: `${path}:${index + 1}` }))
		.filter((item) => typeof item.entry !== "string")
		.map((item) => item.id);

it("page answers the asked 1-based page and the total across the surface C# files", () => {
	const { probe } = ackedProbe("Failure Handling");

	assert.deepEqual(
		[askPage(probe, 1), askPage(probe, TOTAL_SURFACE_FILES)],
		[
			[1, TOTAL_SURFACE_FILES, ORDER_SERVICE_PATH],
			[TOTAL_SURFACE_FILES, TOTAL_SURFACE_FILES, "src/Orders/PaymentClient.cs"],
		],
	);
});

it("page 1 returns whole-file context and surface line ids numbered by file position", () => {
	const { probe } = ackedProbe("Failure Handling");
	const pageOne = readPage(probe, 1);
	const surfaceIds = actualSurfaceLineIds(pageOne.fragments);

	assert.deepEqual(
		[
			pageOne.fragments.some((fragment) => fragment.kind === "context"),
			hasHeadSurfaceFragment(pageOne.fragments),
			surfaceIds.length > 0,
			surfaceIds.every((id) => ORDER_SERVICE_LINE_ID.test(id)),
			surfaceIds,
		],
		[
			true,
			true,
			true,
			true,
			expectedSurfaceLineIds(ORDER_SERVICE_PATH, pageOne.fragments),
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
