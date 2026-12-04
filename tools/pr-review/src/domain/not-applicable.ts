import type { Id } from "../generated/domain/rules.g.ts";
import { Verdict, type VerdictCases } from "./verdict.ts";

class NotApplicable extends Verdict {
	private constructor(rule: Id) {
		super(rule);
		Object.freeze(this);
	}

	static of(rule: Id): NotApplicable {
		return new NotApplicable(rule);
	}

	override fold<Result>(cases: VerdictCases<Result>): Result {
		return cases.notApplicable(this.ruleId);
	}
}

export { NotApplicable };
