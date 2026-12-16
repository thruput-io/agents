import assert from "node:assert/strict";
import { test as it } from "node:test";
import type { Verdict } from "../generated/domain/domain.g.ts";
import { ReviewReport } from "./review-report.ts";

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

it("ReviewReport approves clean verdicts and formats approve summary", () => {
	const report = ReviewReport.of("head222", cleanVerdicts);
	const [fileName, ledger] = report.ledger();

	assert.deepEqual(
		[
			report.approved(),
			report.inlineFindings(),
			report.summary().startsWith("**Verdict: approve**"),
			fileName,
			ledger.includes("R1\tclean"),
		],
		[true, [], true, "review-ledger-head222.txt", true],
	);
});

it("ReviewReport separates line and file violations and renders ledger rows", () => {
	const report = ReviewReport.of("head222", mixedVerdicts);
	const [, ledger] = report.ledger();
	const inline = report.inlineFindings();

	assert.deepEqual(
		[
			report.approved(),
			inline.length,
			inline[0]?.file(),
			inline[0]?.line(),
			report.summary().includes("**Verdict: request-changes**"),
			report.summary().includes("`src/b.cs`"),
			ledger.includes("R1\tviolation\tsrc/a.cs:23\tSwallows error"),
			ledger.includes("R2\tviolation\tsrc/b.cs\tMissing header"),
			ledger.includes(["R3", "notApplicable"].join("\t")),
		],
		[false, 1, "src/a.cs", VIOLATION_LINE, true, true, true, true, true],
	);
});
