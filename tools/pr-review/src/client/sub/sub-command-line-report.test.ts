import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { AllRules } from "../../domain/all-rules.ts";
import { NotValid } from "../../domain/errors.ts";
import type { Probe, ReportRequest, Session } from "../../domain/index.ts";
import { type Ledger, LedgerImpl } from "../../domain/ledger.ts";
import type { RuleId } from "../../domain/rule-id.ts";
import {
	Surface,
	type ValidAnchor,
	type ValidFileAnchor,
	type ValidLineAnchor,
} from "../../domain/surface.ts";
import type { Description, VerdictTarget } from "../../domain/verdict.ts";
import type { Rule } from "../../generated/domain/domain.g.ts";
import { createSubProbeFixture } from "./sub-command-line.test-support.ts";

const reportFixture = createSubProbeFixture();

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

const verdictCollector = (items: object[]): VerdictTarget => ({
	clean: (ruleId: RuleId): void => {
		items.push({ ruleId: ruleId.format((id) => id), type: "clean" });
	},
	notApplicable: (ruleId: RuleId): void => {
		items.push({ ruleId: ruleId.format((id) => id), type: "notApplicable" });
	},
	violation: (
		ruleId: RuleId,
		anchor: ValidAnchor,
		description: Description,
	): void => {
		items.push({
			ruleId: ruleId.format((id) => id),
			type: "violation",
			anchor: formatAnchor(anchor),
			description: description.format((desc) => desc),
		});
	},
});

const formatVerdicts = (ledger: Ledger): readonly object[] => {
	const items: object[] = [];
	const collector = verdictCollector(items);
	for (const verdict of ledger.verdicts()) {
		verdict.deliverTo(collector);
	}
	return items;
};

const runReport = (
	payload: string,
	ledger: Ledger,
): ReadonlyArray<readonly [Probe, Session, readonly object[]]> => {
	const captured: Array<readonly [Probe, Session, readonly object[]]> = [];
	const command = Effect.runSync(reportFixture.progress.report([payload]));
	Effect.runSync(
		command.reportOn({
			acceptReport: (
				probe: Probe,
				session: Session,
				request: ReportRequest,
			) => {
				const next = Effect.runSync(request(ledger, testSurface));
				captured.push([probe, session, formatVerdicts(next)]);
				return Effect.succeed({ remaining: [], status: "ok" });
			},
		}),
	);
	return captured;
};

it("report decodes violation verdict into probe and ledger entry", () => {
	AllRules.use({ rules: [testRule("Stated purpose", "Purpose")] });
	const payload =
		'{"rule":"Stated purpose","verdict":"violation","anchor":{"file":"a.ts","line":1},"description":"Missing purpose"}';

	assert.deepEqual(runReport(payload, LedgerImpl.of("Purpose")), [
		[
			"Purpose",
			reportFixture.session,
			[
				{
					ruleId: "Stated purpose",
					type: "violation",
					description: "Missing purpose",
					anchor: { file: "a.ts", line: 1 },
				},
			],
		],
	]);
});

const expectedReportRun = (
	ruleId: string,
	type: string,
): ReadonlyArray<readonly [Probe, Session, readonly object[]]> => [
	["Purpose", reportFixture.session, [{ ruleId, type }]],
];

it("report decodes clean and N/A verdicts", () => {
	AllRules.use({
		rules: [
			testRule("Delete unused", "Dead Code"),
			testRule("Available", "Reuse"),
		],
	});
	const cleanRuns = runReport(
		'{"rule":"Delete unused","verdict":"clean"}',
		LedgerImpl.of("Dead Code"),
	);
	const naRuns = runReport(
		'{"rule":"Available","verdict":"N/A"}',
		LedgerImpl.of("Reuse"),
	);

	assert.deepEqual(
		[cleanRuns, naRuns],
		[
			expectedReportRun("Delete unused", "clean"),
			expectedReportRun("Available", "notApplicable"),
		],
	);
});

it("report rejects invalid and missing payloads", () => {
	assert.deepEqual(
		[
			Effect.runSync(Effect.flip(reportFixture.progress.report(["not-json"]))),
			Effect.runSync(Effect.flip(reportFixture.progress.report([]))),
		],
		[NotValid, NotValid],
	);
});
