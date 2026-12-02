import { Effect } from "effect";
import { NotAssigned } from "./not-assigned.ts";
import type { Rule } from "./rule.ts";

class Verdict {
	private readonly rule: Rule;

	private constructor(rule: Rule) {
		this.rule = rule;
		Object.freeze(this);
	}

	static on(rule: Rule): Verdict {
		return new Verdict(rule);
	}

	static ruleOf(verdict: Verdict): Rule {
		return verdict.rule;
	}

	among(rules: readonly Rule[]): Effect.Effect<Verdict, NotAssigned> {
		return Effect.fromNullishOr(this.rule.selectFrom(rules)[0]).pipe(
			Effect.map((): Verdict => this),
			Effect.mapError((): NotAssigned => NotAssigned.create()),
		);
	}

	remainingFrom(rules: readonly Rule[]): readonly Rule[] {
		return this.rule.excludeFrom(rules);
	}

	recordIn(verdicts: readonly Verdict[]): readonly Verdict[] {
		return [
			...verdicts.filter(
				(earlier) => earlier.rule.excludeFrom([this.rule]).length > 0,
			),
			this,
		];
	}
}

export { Verdict };
