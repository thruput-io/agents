import { Effect } from "effect";
import type { Id } from "../generated/domain/rules.g.ts";
import type { Anchor } from "./anchor.ts";
import type { Description } from "./description.ts";
import { NotAssigned } from "./not-assigned.ts";
import type { Rule } from "./rule.ts";

interface VerdictCases<Result> {
	violation: (rule: Id, anchor: Anchor, description: Description) => Result;
	clean: (rule: Id) => Result;
	notApplicable: (rule: Id) => Result;
}

abstract class Verdict {
	protected readonly ruleId: Id;

	protected constructor(ruleId: Id) {
		this.ruleId = ruleId;
	}

	abstract fold<Result>(cases: VerdictCases<Result>): Result;

	remainingFrom(rules: readonly Rule[]): readonly Rule[] {
		return rules.filter((rule: Rule) => rule.id !== this.ruleId);
	}

	recordIn(verdicts: readonly Verdict[]): readonly Verdict[] {
		return [
			...verdicts.filter((verdict: Verdict) => verdict.ruleId !== this.ruleId),
			this,
		];
	}

	among(rules: readonly Rule[]): Effect.Effect<Verdict, NotAssigned> {
		return Effect.succeed(this).pipe(
			Effect.filterOrFail(
				() => rules.some((rule: Rule) => rule.id === this.ruleId),
				(): NotAssigned => NotAssigned.create(),
			),
		);
	}
}

export type { VerdictCases };
export { Verdict };
