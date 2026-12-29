import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import { AllRules } from "../../domain/all-rules.ts";
import { DirectoryPath } from "../../domain/directory-path.ts";
import { NotValid } from "../../domain/errors.ts";
import { type Ledger, LedgerImpl } from "../../domain/ledger.ts";
import type { RuleId } from "../../domain/rule-id.ts";
import { SESSION_SEP, Session } from "../../domain/session.ts";
import {
	Surface,
	type ValidAnchor,
	type ValidFileAnchor,
	type ValidLineAnchor,
} from "../../domain/surface.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import type { Description, VerdictTarget } from "../../domain/verdict.ts";
import type {
	ProbeId as Probe,
	Rule,
} from "../../generated/domain/domain.g.ts";
import { reportCommandOf } from "./command-line.ts";
import { ProbeHandle } from "./probe-handle.ts";

const target = "https://github.com/org/repo/pull/1";
const workPath = join(
	mkdtempSync(join(tmpdir(), "cmd-report-")),
	`sess${SESSION_SEP}${encodeURIComponent(target)}`,
);
mkdirSync(workPath, { recursive: true });
const workSession = Session.of(
	Effect.runSync(DirectoryPath.from(workPath)),
	TargetUrl.of(target),
);
const handle = ProbeHandle.from(
	Buffer.from(`Purpose\n${workPath}`).toString("base64url"),
);

const testRule = (id: string, group: Probe): Rule => ({
	id,
	marker: "MUST",
	group,
	parent: "Do One Thing",
	body: "Rule.",
});

const testSurface = Surface.of([
	{
		path: "a.ts",
		fragments: [
			{
				kind: "surface",
				side: "head",
				lines: [{ idToReportViolationOn: "a.ts:1", text: "1" }],
			},
		],
	},
]);

const formatAnchor = (anchor: ValidAnchor): object =>
	anchor.classify<object>({
		file: (fa: ReturnType<typeof ValidFileAnchor.of>): object =>
			fa.format((a: { readonly file: string }): object => a),
		line: (la: ReturnType<typeof ValidLineAnchor.of>): object =>
			la.format(
				(a: { readonly file: string; readonly line: number }): object => a,
			),
	});

const formatVerdicts = (ledger: Ledger): readonly object[] => {
	const items: object[] = [];
	const collector: VerdictTarget = {
		clean: (ruleId: RuleId): void => {
			items.push({
				ruleId: ruleId.format((id: string): string => id),
				type: "clean",
			});
		},
		notApplicable: (ruleId: RuleId): void => {
			items.push({
				ruleId: ruleId.format((id: string): string => id),
				type: "notApplicable",
			});
		},
		violation: (
			ruleId: RuleId,
			anchor: ValidAnchor,
			description: Description,
		): void => {
			items.push({
				ruleId: ruleId.format((id: string): string => id),
				type: "violation",
				anchor: formatAnchor(anchor),
				description: description.format((desc: string): string => desc),
			});
		},
	};
	for (const v of ledger.verdicts()) {
		v.deliverTo(collector);
	}
	return items;
};

it("report decodes violation CommandReport JSON into Probe and Verdict", () => {
	AllRules.use({ rules: [testRule("Stated purpose", "Purpose")] });
	const payload =
		'{"rule":"Stated purpose","verdict":"violation","anchor":{"file":"a.ts","line":1},"description":"Missing purpose"}';
	const [probe, applyReport] = Effect.runSync(
		reportCommandOf(handle, [payload]),
	);
	const next = Effect.runSync(
		applyReport(LedgerImpl.of("Purpose"), testSurface),
	);

	assert.deepEqual(
		[probe, formatVerdicts(next)],
		[
			["Purpose", workSession],
			[
				{
					ruleId: "Stated purpose",
					type: "violation",
					description: "Missing purpose",
					anchor: { file: "a.ts", line: 1 },
				},
			],
		],
	);
});

it("report decodes clean and N/A CommandReport JSON into Probe and Verdict", () => {
	AllRules.use({
		rules: [
			testRule("Delete unused", "Dead Code"),
			testRule("Available", "Reuse"),
		],
	});
	const [, applyClean] = Effect.runSync(
		reportCommandOf(handle, ['{"rule":"Delete unused","verdict":"clean"}']),
	);
	const [, applyNa] = Effect.runSync(
		reportCommandOf(handle, ['{"rule":"Available","verdict":"N/A"}']),
	);
	const cleanLedger = Effect.runSync(
		applyClean(LedgerImpl.of("Dead Code"), testSurface),
	);
	const naLedger = Effect.runSync(applyNa(LedgerImpl.of("Reuse"), testSurface));

	assert.deepEqual(
		[formatVerdicts(cleanLedger), formatVerdicts(naLedger)],
		[
			[{ ruleId: "Delete unused", type: "clean" }],
			[{ ruleId: "Available", type: "notApplicable" }],
		],
	);
});

it("report with invalid JSON or wrong shape is not valid", () => {
	assert.equal(
		Effect.runSync(Effect.flip(reportCommandOf(handle, ["not-json"]))),
		NotValid,
	);
	assert.equal(
		Effect.runSync(Effect.flip(reportCommandOf(handle, []))),
		NotValid,
	);
});
