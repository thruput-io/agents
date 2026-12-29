import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { AllRules } from "../domain/all-rules.ts";
import { DirectoryPath } from "../domain/directory-path.ts";
import { NotValid } from "../domain/errors.ts";
import { Forward } from "../domain/forward.ts";
import { FullContext } from "../domain/full-context.ts";
import { Instructions } from "../domain/instructions.ts";
import { LedgerImpl } from "../domain/ledger.ts";
import { RuleId } from "../domain/rule-id.ts";
import { Clean } from "../domain/verdict.ts";
import type { Rule, SurfaceFile } from "../generated/domain/domain.g.ts";
import { encode as encodeAck } from "./sub/ack-response.ts";
import { encode as encodeContext } from "./sub/context-response.ts";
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

const SECONDS_LEFT = 240;

it("a standing is answered by the ids of the rules left and status line", () => {
	AllRules.use({
		rules: [firstRule, { ...secondRule, group: "Purpose" }],
	});
	const ledger = Effect.runSync(
		LedgerImpl.of("Purpose").report(Clean.of(RuleId.of(firstRule.id))),
	);
	assert.deepEqual(
		Effect.runSync(encodeAck(Effect.succeed([ledger, SECONDS_LEFT] as const))),
		{
			remaining: [secondRule.id],
			status: "1/2 verdicts, time left : 240 seconds",
		},
	);
});

it("a definition is answered as its formatted text across corpus entry shapes", () => {
	assert.deepEqual(
		[
			Effect.runSync(encodeDefine(Effect.succeed(firstRule))),
			Effect.runSync(
				encodeDefine(
					Effect.succeed({ id: "Purpose", specification: "a definition" }),
				),
			),
			Effect.runSync(
				encodeDefine(
					Effect.succeed({
						id: "Axiom",
						parent: "Value",
						specification: "a taxonomy level",
					}),
				),
			),
			Effect.runSync(
				encodeDefine(
					Effect.succeed({ id: "Speed Through Discipline", body: "a value" }),
				),
			),
		],
		[
			"Parent: Do One Thing\n\nState the [[Purpose]] of every [[Change]].",
			"a definition",
			"Parent: Value\n\na taxonomy level",
			"a value",
		],
	);
});

it("a page view is answered with its 1-based page number, total, path, and surface/context fragments", () => {
	const file: SurfaceFile = {
		path: "a.ts",
		fragments: [
			{ kind: "context", lines: ["before"] },
			{
				kind: "surface",
				side: "head",
				lines: [{ idToReportViolationOn: "a.ts:2", text: "a page" }],
			},
		],
	};

	assert.deepEqual(
		Effect.runSync(
			encodePage(
				Effect.succeed([[Forward.create()], [Forward.create()], file]),
			),
		),
		{
			page: 1,
			total: 1,
			path: "a.ts",
			fragments: [
				{ kind: "context", lines: ["before"] },
				{
					kind: "surface",
					side: "head",
					lines: [{ idToReportViolationOn: "a.ts:2", text: "a page" }],
				},
			],
		},
	);
});

it("instructions are answered by their four parts, formatting repo context without exposing a handle", () => {
	const boundRepo = Instructions.bound(
		[["a step"], "a task", ["rules: answers rules"], "a request"],
		["Reuse", Effect.runSync(DirectoryPath.from("/work")), "repo"],
	);
	const encodedBound = Effect.runSync(
		encodeInstructions(Effect.succeed(boundRepo)),
	);

	assert.deepEqual(
		[
			Effect.runSync(encodeInstructions(Effect.succeed(instructions))),
			encodedBound.context,
			encodedBound.usage,
		],
		[
			{
				workflow: ["a step"],
				context: "a task",
				usage: ["a command"],
				request: "a request",
			},
			"a task\nRepository: /work/repo",
			["rules: answers rules"],
		],
	);
});

it("encodeContext encodes manifest and preserves LookupFailure details", () => {
	const ok = FullContext.of({
		files: [{ path: "src/a.ts", lines: ["const a = 1;"] }],
	});
	const withCause = Effect.runSync(
		Effect.flip(
			encodeContext(Effect.fail(NotValid.fromCause(new Error("corrupt yaml")))),
		),
	);
	const bare = Effect.runSync(
		Effect.flip(encodeContext(Effect.fail(NotValid))),
	);

	assert.deepEqual(
		[Effect.runSync(encodeContext(Effect.succeed(ok))), withCause, bare],
		[
			{ files: [{ path: "src/a.ts", lines: ["const a = 1;"] }] },
			{ failure: "notValid", details: "corrupt yaml" },
			{ failure: "notValid" },
		],
	);
});
