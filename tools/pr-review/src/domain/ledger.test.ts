import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import type { Rule, Verdict } from "../generated/domain/domain.g.ts";
import { NotAssigned } from "./errors.ts";
import { Ledger } from "./ledger.ts";
import { Posting } from "./posting.ts";
import { TargetUrl } from "./target-url.ts";

const rule: Rule = {
	id: "No silent catch",
	marker: "MUST NOT",
	group: "Failure Handling",
	parent: "Fail fast",
	body: "Never swallow [[Exception]]s.",
};
const otherRule: Rule = {
	id: "Stated purpose",
	marker: "MUST",
	group: "Purpose",
	parent: "Do One Thing",
	body: "State purpose.",
};
const MAX_TIME = 300;
const verdict: Verdict = { ruleId: rule.id, type: "clean" };
const wrongVerdict: Verdict = { ruleId: otherRule.id, type: "clean" };
const target = TargetUrl.of("/r@a..b");

it("Ledger round-trips review data and tracks prepared, posted, and failed states", () => {
	const initial = Ledger.prepared(target);
	const roundTripped = Ledger.assemble(
		[initial.target(), initial.posting()],
		{},
	);
	const posted = initial.failed().posted();
	const failed = initial.failed();
	assert.deepEqual(
		[
			roundTripped.target(),
			roundTripped.posting(),
			roundTripped.unjudged({ rules: [rule] }),
			posted.posting(),
			failed.posting(),
		],
		[
			target,
			Posting.from("pending"),
			[rule],
			Posting.from("posted"),
			Posting.from("failed"),
		],
	);
});

it("Ledger reports assigned verdicts, rejects unassigned ones, and computes status", () => {
	const prepared = Ledger.prepared(target);
	const reported = Effect.runSync(
		prepared.report("Failure Handling", verdict, { rules: [rule, otherRule] }),
	);
	const unassigned = Effect.runSync(
		Effect.flip(
			prepared.report("Failure Handling", wrongVerdict, {
				rules: [rule, otherRule],
			}),
		),
	);
	const standing = reported.status(
		"Failure Handling",
		{ rules: [rule, otherRule] },
		MAX_TIME,
	);
	assert.deepEqual(
		[
			unassigned,
			reported.verdicts(),
			standing.completed(),
			standing.total(),
			standing.secondsRemaining() <= MAX_TIME,
		],
		[NotAssigned, [verdict], 1, 1, true],
	);
});
