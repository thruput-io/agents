import type { Id } from "../generated/domain/rules.g.ts";
import { Verdict, type VerdictCases } from "./verdict.ts";

class Clean extends Verdict {
	private constructor(rule: Id) {
		super(rule);
		Object.freeze(this);
	}

	static of(rule: Id): Clean {
		return new Clean(rule);
	}

	override fold<Result>(cases: VerdictCases<Result>): Result {
		return cases.clean(this.ruleId);
	}
}

export { Clean };
