import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Review } from "../../domain/review.ts";
import { RuleId } from "../../domain/rule-id.ts";
import { ValidFileAnchor, ValidLineAnchor } from "../../domain/surface.ts";
import { Clean, Description, Violation } from "../../domain/verdict.ts";
import { ReviewTemplates } from "./review-templates.ts";

const SHA = "abc1234";

it("formats inline and file findings with rule slug and description", () => {
	const finding = ReviewTemplates.finding(
		"Tell, don't ask",
		"Invoke a domain method",
	);
	const fileFinding = ReviewTemplates.fileFinding(
		"src/a.ts",
		"Tell, don't ask",
		"Invoke a domain method",
	);

	assert.equal(finding.includes("Tell, don't ask"), true);
	assert.equal(finding.includes("Invoke a domain method"), true);
	assert.equal(fileFinding.includes("src/a.ts"), true);
	assert.equal(ReviewTemplates.adoPath("src/a.ts"), "/src/a.ts");
	assert.equal(ReviewTemplates.adoPath("/src/a.ts"), "/src/a.ts");
});

const violatingReview = Review.of([
	Violation.of(
		RuleId.of("No silent catch"),
		ValidLineAnchor.of({ file: "src/a.ts", line: 2 }),
		Description.of("Swallowed"),
	),
	Violation.of(
		RuleId.of("Delete unused"),
		ValidFileAnchor.of({ file: "src/b.ts" }),
		Description.of("Unused"),
	),
	Clean.of(RuleId.of("Stated purpose")),
]);

const runScan = (): {
	readonly lineFiles: readonly string[];
	readonly fileFindings: readonly string[];
	readonly rows: readonly object[];
	readonly counts: readonly [number, number];
} => {
	const lineFiles: string[] = [];
	const fileFindings: string[] = [];
	const rows: object[] = [];
	const counts = ReviewTemplates.scan(violatingReview, [
		(target: { readonly file: string; readonly line: number }): void => {
			lineFiles.push(target.file);
		},
		(file: string, id: string, desc: string): void => {
			fileFindings.push(ReviewTemplates.fileFinding(file, id, desc));
		},
		(row: object): void => {
			rows.push(row);
		},
	]);
	return { lineFiles, fileFindings, rows, counts };
};

it("renders GitHub summaries and Azure ledger in a single scan", () => {
	const ghApprove = ReviewTemplates.githubSummary(SHA, [1, 0], []);
	const { lineFiles, fileFindings, rows, counts } = runScan();
	const ghReject = ReviewTemplates.githubSummary(SHA, counts, fileFindings);
	const [ledgerName, ledgerBody] = ReviewTemplates.azureLedger(SHA, rows);

	assert.deepEqual(
		[
			lineFiles,
			ghApprove.includes(SHA),
			ghReject.includes("src/b.ts"),
			ledgerName.includes(SHA),
			ledgerBody.includes("src/a.ts:2"),
		],
		[["src/a.ts"], true, true, true, true],
	);
});
