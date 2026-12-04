import type { Group, Rule } from "../generated/domain/rules.g.ts";
import type { Verdict } from "./verdict.ts";

class Rulebook {
	private readonly heldRules: readonly Rule[];

	private constructor(rules: readonly Rule[]) {
		this.heldRules = Object.freeze([...rules]);
		Object.freeze(this);
	}

	static of(rules: readonly Rule[]): Rulebook {
		return new Rulebook(rules);
	}

	select(predicate: (rule: Rule) => boolean): readonly Rule[] {
		return this.heldRules.filter(predicate);
	}

	inGroup(group: Group): readonly Rule[] {
		return this.select((rule: Rule) => rule.group === group);
	}

	unjudgedInGroup(group: Group, verdicts: readonly Verdict[]): readonly Rule[] {
		return this.select(
			(rule: Rule) =>
				rule.group === group &&
				!verdicts.some((verdict: Verdict) => verdict.isFor(rule)),
		);
	}
}

export { Rulebook };
