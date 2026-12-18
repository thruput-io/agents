import type { RuleId as GeneratedRuleId } from "../generated/domain/domain.g.ts";

class RuleId {
	private readonly raw: GeneratedRuleId;

	private constructor(raw: GeneratedRuleId) {
		this.raw = raw;
		Object.freeze(this);
	}

	static of(raw: GeneratedRuleId): RuleId {
		return new RuleId(raw);
	}

	sameAs(other: RuleId): boolean {
		return this.raw === other.raw;
	}

	format<Result>(render: (label: GeneratedRuleId) => Result): Result {
		return render(this.raw);
	}
}

export { RuleId };
