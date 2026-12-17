import type {
	ProbeId,
	Rule,
	Rules,
	Verdict,
} from "../generated/domain/domain.g.ts";
import { RuleId } from "./rule-id.ts";

const unjudgedIn = (
	rules: readonly Rule[],
	judged: readonly Verdict[],
): readonly Rule[] => {
	const judgedIds = judged.map((entry) => RuleId.of(entry.ruleId));
	return rules.filter((rule) => {
		const id = RuleId.of(rule.id);
		return !judgedIds.some((done) => done.sameAs(id));
	});
};

const isAssigned = (
	ruleGroup: ProbeId,
	verdict: Verdict,
	rules: Rules,
): boolean => {
	const verdictId = RuleId.of(verdict.ruleId);
	return rules.rules.some(
		(rule) => rule.group === ruleGroup && RuleId.of(rule.id).sameAs(verdictId),
	);
};

const verdictsOf = (
	byProbe: Readonly<Record<string, readonly Verdict[]>>,
	probe: string,
): readonly Verdict[] => {
	const existing = byProbe[probe];
	if (existing === undefined) {
		return [];
	}
	return existing;
};

export { isAssigned, unjudgedIn, verdictsOf };
