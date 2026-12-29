import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test as it } from "node:test";
import { Effect } from "effect";
import { NotValid } from "../../domain/errors.ts";
import { Forward } from "../../domain/forward.ts";
import { FullContext } from "../../domain/full-context.ts";
import type {
	GovernanceEntry,
	PageStanding,
	Rule,
} from "../../domain/index.ts";
import { Instructions } from "../../domain/instructions.ts";
import { type Ledger, LedgerImpl } from "../../domain/ledger.ts";
import { ProbeHandle } from "../common/probe-handle.ts";
import { run } from "../common/runner.ts";
import { probeUsage, subTool } from "./sub-commands.ts";

const sampleRule: Rule = {
	id: "No silent catch",
	marker: "MUST NOT",
	group: "Failure Handling",
	parent: "Fail fast",
	body: "Never swallow [[Exception]]s.",
};

const handle = ProbeHandle.from(
	Buffer.from("Failure Handling\n/work/s__%2Frepo%40a..b").toString(
		"base64url",
	),
);
const ackSentence =
	"By sending this ack I acknowledge I read all instructions and implicitly I know how to use the review tool";

const told = Instructions.of([["Step 1"], "Inspect errors", ["rules"], "Ack"]);

const step = Forward.create();
const pageStanding: PageStanding = [
	[step],
	[step],
	{
		path: "src/a.ts",
		fragments: [
			{
				kind: "surface",
				side: "head",
				lines: [{ idToReportViolationOn: "src/a.ts:1", text: "const x = 1;" }],
			},
		],
	},
];

const MAX_TIME = 300;
const baseControllers = {
	briefing: {
		instructions: (): Effect.Effect<Instructions> => Effect.succeed(told),
		rules: (): Effect.Effect<readonly Rule[]> => Effect.succeed([sampleRule]),
		define: (): Effect.Effect<GovernanceEntry> =>
			Effect.succeed({ id: "Primitive", specification: "A scalar." }),
	},
	context: {
		context: (): Effect.Effect<FullContext, NotValid> =>
			Effect.succeed(
				FullContext.of({
					files: [{ path: "src/caller.ts", lines: ["run();"] }],
				}),
			),
	},
	paging: {
		page: (): Effect.Effect<PageStanding> => Effect.succeed(pageStanding),
	},
	progress: {
		ack: (): Effect.Effect<readonly [Ledger, number]> =>
			Effect.succeed([LedgerImpl.of("Failure Handling"), MAX_TIME] as const),
		report: (): Effect.Effect<readonly [Ledger, number]> =>
			Effect.succeed([LedgerImpl.of("Failure Handling"), MAX_TIME] as const),
	},
};
const commands = subTool(handle, baseControllers);

it("subTool routes -h, instructions, rules, define, and page without exposing handle", async () => {
	const help = await Effect.runPromise(run(commands, ["-h"]));
	const instr = await Effect.runPromise(run(commands, ["instructions"]));
	const rules = await Effect.runPromise(run(commands, ["rules"]));
	const def = await Effect.runPromise(run(commands, ["define", "primitive"]));
	const page = await Effect.runPromise(run(commands, ["page", "1"]));

	assert.deepEqual(
		[
			probeUsage.length > 0,
			help.exitCode,
			instr.exitCode,
			rules.exitCode,
			def.exitCode,
			page.exitCode,
			page.line.includes('"path":"src/a.ts"'),
		],
		[true, 0, 0, 0, 0, 0, true],
	);
});

it("subTool routes context and encodes NotValid failure when lookup fails", async () => {
	const ctx = await Effect.runPromise(run(commands, ["context"]));
	const failing = subTool(handle, {
		...baseControllers,
		context: {
			context: (): Effect.Effect<FullContext, NotValid> =>
				Effect.fail(NotValid),
		},
	});
	const res = await Effect.runPromise(run(failing, ["context"]));

	assert.deepEqual(
		[ctx.exitCode, ctx.line, res.exitCode, res.line],
		[
			0,
			'{"files":[{"path":"src/caller.ts","lines":["run();"]}]}\n',
			1,
			'{"failure":"notValid"}\n',
		],
	);
});

it("subTool routes ack (valid and invalid sentence) and report", async () => {
	const ackOk = await Effect.runPromise(run(commands, ["ack", ackSentence]));
	const ackBad = await Effect.runPromise(run(commands, ["ack", "no"]));
	const reported = await Effect.runPromise(
		run(commands, ["report", `{"rule":"${sampleRule.id}","verdict":"clean"}`]),
	);

	assert.deepEqual(
		[
			ackOk.exitCode,
			ackBad.exitCode,
			ackBad.line.includes('"workflow":'),
			reported.exitCode,
			reported.line.includes('"remaining":[]'),
		],
		[0, 1, true, 0, true],
	);
});
