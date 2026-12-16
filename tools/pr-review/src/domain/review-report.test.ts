import assert from "node:assert/strict";
import { test as it } from "node:test";
import type { Verdict } from "../generated/domain/domain.g.ts";
import { CommitSha } from "./commit-sha.ts";
import type { InlineFinding } from "./inline-finding.ts";
import { ReviewReport } from "./review-report.ts";

const VIOLATION_LINE = 23;
const HEAD_SHA = CommitSha.of("head222");

const findingCoords = (finding: InlineFinding): readonly [string, number] =>
	finding.fold((path, line) => [path, line] as const);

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
	const report = ReviewReport.of(HEAD_SHA, cleanVerdicts);
	const [fileName, ledger] = report.ledger().fold((n, c) => [n, c] as const);
	const summary = report.foldSummary((text) => text);

	assert.deepEqual(
		[
			report.outcome({ approve: () => true, requestChanges: () => false }),
			report.mapFindings(findingCoords),
			summary.startsWith("**Verdict: approve**"),
			fileName,
			ledger.includes("R1\tclean"),
		],
		[true, [], true, "review-ledger-head222.txt", true],
	);
});

it("ReviewReport separates line and file violations and renders ledger rows", () => {
	const report = ReviewReport.of(HEAD_SHA, mixedVerdicts);
	const ledger = report.ledger().fold((_n, c) => c);
	const summary = report.foldSummary((text) => text);
	const inline = report.mapFindings(findingCoords);

	assert.deepEqual(
		[
			report.outcome({ approve: () => true, requestChanges: () => false }),
			inline,
			summary.includes("**Verdict: request-changes**"),
			summary.includes("`src/b.cs`"),
			ledger.includes("R1\tviolation\tsrc/a.cs:23\tSwallows error"),
			ledger.includes("R2\tviolation\tsrc/b.cs\tMissing header"),
			ledger.includes(["R3", "notApplicable"].join("\t")),
		],
		[false, [["src/a.cs", VIOLATION_LINE]], true, true, true, true, true],
	);
});
