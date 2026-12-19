import type { Group, Rule, Rules } from "../generated/domain/domain.g.ts";
import { RuleId } from "./rule-id.ts";

let entries: readonly Rule[] = [];

const AllRules = {
	use(rules: Rules): void {
		entries = rules.rules;
	},

	forGroup(group: Group): readonly Rule[] {
		return entries.filter((rule: Rule) => rule.group === group);
	},

	groups(): readonly Group[] {
		return [...new Set(entries.map((rule: Rule) => rule.group))];
	},

	isAssigned(group: Group, ruleId: RuleId): boolean {
		return entries.some(
			(rule: Rule) =>
				rule.group === group && RuleId.of(rule.id).sameAs(ruleId),
		);
	},
};

export { AllRules };
