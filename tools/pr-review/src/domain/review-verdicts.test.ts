import assert from "node:assert/strict";
import { test as it } from "node:test";
import type { Verdict } from "../generated/domain/domain.g.ts";
import { ReviewVerdicts } from "./review-verdicts.ts";

const VIOLATION_LINE = 23;

const cleanVerdicts: readonly Verdict[] = [{ ruleId: "R1", type: "clean" }];
const mixedVerdicts: readonly Verdict[] = [
	{
		ruleId: "R1",
		type: "violation",
		description: "Swallows error",
		anchor: { file: "src/a.cs", line: VIOLATION_LINE },
	},
	{
		ruleId: "R2",
		type: "violation",
		description: "Missing header",
		anchor: { file: "src/b.cs" },
	},
	{ ruleId: "R3", type: "notApplicable" },
];

it("ReviewVerdicts approves clean verdicts and classifies line vs file violations", () => {
	const clean = ReviewVerdicts.of(cleanVerdicts);
	const mixed = ReviewVerdicts.of(mixedVerdicts);

	assert.deepEqual(
		[
			clean.outcome({ approve: () => true, requestChanges: () => false }),
			clean.lineViolations().length,
			clean.fileViolations().length,
			mixed.outcome({ approve: () => true, requestChanges: () => false }),
			mixed.lineViolations().map(([v, a]) => [v.ruleId, a.file, a.line]),
			mixed.fileViolations().map(([v, a]) => [v.ruleId, a.file]),
			mixed.all().length,
		],
		[
			true,
			0,
			0,
			false,
			[["R1", "src/a.cs", VIOLATION_LINE]],
			[["R2", "src/b.cs"]],
			mixedVerdicts.length,
		],
	);
});
