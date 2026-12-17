import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import type { SurfaceFile, Verdict } from "../generated/domain/domain.g.ts";
import { Anchor } from "./anchor.ts";
import { NoPage, NotValid } from "./errors.ts";
import { Forward } from "./forward.ts";
import { Surface } from "./surface.ts";
import { VerdictState } from "./verdict.ts";

const fileA: SurfaceFile = {
	path: "src/a.ts",
	fragments: [
		{ kind: "context", lines: ["before"] },
		{
			kind: "surface",
			side: "head",
			lines: [{ idToReportViolationOn: "src/a.ts:2", text: "added" }],
		},
	],
};

it("Surface projects pages by steps and fails with NoPage out of bounds", () => {
	const surface = Surface.of([fileA]);
	const one = [Forward.create()];
	const two = [Forward.create(), Forward.create()];
	assert.deepEqual(
		[
			Effect.runSync(surface.page(one)),
			Effect.runSync(Effect.flip(surface.page(two))),
		],
		[[one, one, fileA], NoPage],
	);
});

const onLine: Verdict = {
	ruleId: "R1",
	type: "violation",
	anchor: { file: "src/a.ts", line: 2 },
	description: "bad",
};
const onFile: Verdict = {
	ruleId: "R1",
	type: "violation",
	anchor: { file: "src/a.ts" },
	description: "bad",
};
const onContext: Verdict = {
	ruleId: "R1",
	type: "violation",
	anchor: { file: "src/a.ts", line: 1 },
	description: "bad",
};
const clean: Verdict = { ruleId: "R1", type: "clean" };

it("Surface verifies line/file surface anchors and rejects context lines", () => {
	const surface = Surface.of([fileA]);
	const lineV = VerdictState.violation(
		onLine,
		Anchor.line({ file: "src/a.ts", line: 2 }),
	);
	const fileV = VerdictState.violation(
		onFile,
		Anchor.file({ file: "src/a.ts" }),
	);
	const ctxV = VerdictState.violation(
		onContext,
		Anchor.line({ file: "src/a.ts", line: 1 }),
	);
	assert.deepEqual(
		[
			Effect.runSync(surface.verify(lineV)),
			Effect.runSync(surface.verify(fileV)),
			Effect.runSync(Effect.flip(surface.verify(ctxV))),
			Effect.runSync(surface.verify(VerdictState.clean(clean))),
		],
		[onLine, onFile, NotValid, clean],
	);
});
