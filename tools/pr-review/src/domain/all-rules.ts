import type { Group, Rule, Rules } from "../generated/domain/domain.g.ts";
import { RuleId } from "./rule-id.ts";

class AllRules {
	private static readonly entries: readonly Rule[] = [];

	static isAssigned(group: Group, ruleId: RuleId): boolean {
		return AllRules.entries.some(
			(rule) => rule.group === group && RuleId.of(rule.id).sameAs(ruleId),
		);
	}
}

export { AllRules };
