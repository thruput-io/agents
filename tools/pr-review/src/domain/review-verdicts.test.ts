import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Anchor } from "./anchor.ts";
import { ReviewVerdicts } from "./review-verdicts.ts";
import { RuleId } from "./rule-id.ts";
import { VerdictState } from "./verdict.ts";

const VIOLATION_LINE = 23;

const cleanVerdicts: readonly VerdictState[] = [
	VerdictState.clean({ ruleId: "R1", type: "clean" }),
];
const mixedVerdicts: readonly VerdictState[] = [
	VerdictState.violation(
		{
			ruleId: "Tell, don't ask",
			type: "violation",
			description: "Swallows error",
			anchor: { file: "src/a.cs", line: VIOLATION_LINE },
		},
		Anchor.line({ file: "src/a.cs", line: VIOLATION_LINE }),
	),
	VerdictState.violation(
		{
			ruleId: "No silent catch",
			type: "violation",
			description: "Missing header",
			anchor: { file: "src/b.cs" },
		},
		Anchor.file({ file: "src/b.cs" }),
	),
	VerdictState.notApplicable({ ruleId: "R3", type: "notApplicable" }),
];

it("ReviewVerdicts approves clean verdicts and classifies line vs file violations with RuleId", () => {
	const clean = ReviewVerdicts.of(cleanVerdicts);
	const mixed = ReviewVerdicts.of(mixedVerdicts);

	assert.deepEqual(
		[
			clean.outcome({ approve: () => true, requestChanges: () => false }),
			clean.lineViolations().length,
			clean.fileViolations().length,
			mixed.outcome({ approve: () => true, requestChanges: () => false }),
			mixed.lineViolations().map(([id, , a]) => [id, a.file, a.line]),
			mixed.fileViolations().map(([id, , a]) => [id, a.file]),
			mixed.all().length,
		],
		[
			true,
			0,
			0,
			false,
			[[RuleId.of("Tell, don't ask"), "src/a.cs", VIOLATION_LINE]],
			[[RuleId.of("No silent catch"), "src/b.cs"]],
			mixedVerdicts.length,
		],
	);
});
