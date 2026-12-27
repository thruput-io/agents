import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Review } from "./review.ts";
import { RuleId } from "./rule-id.ts";
import { ValidFileAnchor, ValidLineAnchor } from "./surface.ts";
import {
	Clean,
	Description,
	NotApplicable,
	type Verdict,
	Violation,
} from "./verdict.ts";

const VIOLATION_LINE = 23;

const cleanVerdicts: readonly Verdict[] = [Clean.of(RuleId.of("R1"))];
const mixedVerdicts: readonly Verdict[] = [
	Violation.of(
		RuleId.of("Tell, don't ask"),
		ValidLineAnchor.of({ file: "src/a.cs", line: VIOLATION_LINE }),
		Description.of("Swallows error"),
	),
	Violation.of(
		RuleId.of("No silent catch"),
		ValidFileAnchor.of({ file: "src/b.cs" }),
		Description.of("Missing header"),
	),
	NotApplicable.of(RuleId.of("R3")),
];

it("Review approves clean verdicts and classifies line vs file violations", () => {
	const clean = Review.of(cleanVerdicts);
	const mixed = Review.of(mixedVerdicts);

	assert.deepEqual(
		[
			clean.outcome({ approve: () => true, requestChanges: () => false }),
			clean.verdicts().length,
			mixed.outcome({ approve: () => true, requestChanges: () => false }),
			mixed.verdicts().length,
		],
		[true, 1, false, mixedVerdicts.length],
	);
});
