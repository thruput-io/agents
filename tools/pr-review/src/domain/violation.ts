import type { Id } from "../generated/domain/rules.g.ts";
import type { Anchor } from "./anchor.ts";
import type { Description } from "./description.ts";
import { Verdict, type VerdictCases } from "./verdict.ts";

class Violation extends Verdict {
	private readonly anchor: Anchor;
	private readonly description: Description;

	private constructor(rule: Id, anchor: Anchor, description: Description) {
		super(rule);
		this.anchor = anchor;
		this.description = description;
		Object.freeze(this);
	}

	static of(rule: Id, anchor: Anchor, description: Description): Violation {
		return new Violation(rule, anchor, description);
	}

	override fold<Result>(cases: VerdictCases<Result>): Result {
		return cases.violation(this.ruleId, this.anchor, this.description);
	}
}

export { Violation };
