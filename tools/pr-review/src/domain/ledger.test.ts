import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { AllRules } from "./all-rules.ts";
import { NotAssigned } from "./errors.ts";
import { LedgerImpl } from "./ledger.ts";
import { RuleId } from "./rule-id.ts";
import { ValidFileAnchor } from "./surface.ts";
import { Clean, Description, Violation } from "./verdict.ts";

const rule = {
	id: "No silent catch",
	marker: "MUST NOT" as const,
	group: "Failure Handling" as const,
	parent: "Fail fast",
	body: "Never swallow [[Exception]]s.",
};
const otherRule = {
	id: "Stated purpose",
	marker: "MUST" as const,
	group: "Purpose" as const,
	parent: "Do One Thing",
	body: "State purpose.",
};

it("Ledger reports assigned verdicts and rejects unassigned or duplicate ones", () => {
	AllRules.use({ rules: [rule, otherRule] });
	const prepared = LedgerImpl.of("Failure Handling");
	const ruleId = RuleId.of(rule.id);
	const reported = Effect.runSync(prepared.report(Clean.of(ruleId)));
	const unassigned = Effect.runSync(
		Effect.flip(prepared.report(Clean.of(RuleId.of(otherRule.id)))),
	);
	const duplicate = Effect.runSync(
		Effect.flip(reported.report(Clean.of(ruleId))),
	);
	const violation = Effect.runSync(
		LedgerImpl.of("Purpose").report(
			Violation.of(
				RuleId.of(otherRule.id),
				ValidFileAnchor.of({ file: "src/a.ts" }),
				Description.of("missing purpose"),
			),
		),
	);
	assert.deepEqual(
		[unassigned, duplicate, violation !== undefined],
		[NotAssigned, NotAssigned, true],
	);
});
