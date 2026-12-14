import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { Anchor } from "../domain/anchor.ts";
import { Forward } from "../domain/forward.ts";
import { Instructions } from "../domain/instructions.ts";
import { Page } from "../domain/page.ts";
import { SurfaceHunk } from "../domain/surface-hunk.ts";
import { SurfaceLine } from "../domain/surface-line.ts";
import type { Rule } from "../generated/domain/domain.g.ts";
import { encode as encodeAck } from "./sub/ack-response.ts";
import { encode as encodeDefine } from "./sub/define-response.ts";
import { encode as encodeInstructions } from "./sub/instructions-response.ts";
import { encode as encodePage } from "./sub/page-response.ts";
import { encode as encodeRules } from "./sub/rules-response.ts";

const firstRule: Rule = {
	id: "Stated purpose",
	marker: "MUST",
	group: "Purpose",
	parent: "Do One Thing",
	body: "State the [[Purpose]] of every [[Change]].",
};
const secondRule: Rule = {
	id: "Delete unused",
	marker: "MUST",
	group: "Dead Code",
	parent: "Do One Thing",
	body: "Delete unused code.",
};

const instructions = Instructions.of([
	["a step"],
	"a task",
	["a command"],
	"a request",
]);

it("rules are answered using the governance rule shape as-is", () => {
	assert.deepEqual(Effect.runSync(encodeRules(Effect.succeed([firstRule]))), {
		rules: [firstRule],
	});
});

it("a standing is answered by the ids of the rules left", () => {
	assert.deepEqual(Effect.runSync(encodeAck(Effect.succeed([secondRule]))), {
		remaining: [secondRule.id],
	});
});

it("a definition is answered as its text", () => {
	assert.equal(
		Effect.runSync(encodeDefine(Effect.succeed("a definition"))),
		"a definition",
	);
});

it("a page view is answered with its 1-based page number, total, path, and surface/context fragments", () => {
	const page = Page.of("a.ts", [
		SurfaceHunk.of([
			SurfaceLine.context(Anchor.of("a.ts:1"), Anchor.of("a.ts:1"), "ctx"),
		]),
		SurfaceHunk.of([SurfaceLine.added(Anchor.of("a.ts:2"), "a page")]),
	]);

	assert.deepEqual(
		Effect.runSync(
			encodePage(
				Effect.succeed([[Forward.create()], [Forward.create()], page]),
			),
		),
		{
			page: 1,
			total: 1,
			path: "a.ts",
			fragments: [
				{ kind: "context", lines: ["ctx"] },
				{
					kind: "surface",
					side: "head",
					lines: [{ idToReportViolationOn: "a.ts:2", text: "a page" }],
				},
			],
		},
	);
});

it("instructions are answered by their four parts", () => {
	assert.deepEqual(
		Effect.runSync(encodeInstructions(Effect.succeed(instructions))),
		{
			workflow: ["a step"],
			context: "a task",
			usage: ["a command"],
			request: "a request",
		},
	);
});
