import type {
	ProbeId,
	Rule,
	Rules,
	Verdict,
} from "../generated/domain/domain.g.ts";
import { RuleId } from "./rule-id.ts";

const MS_PER_SECOND = 1000;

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

const elapsedSince = (ackedAt: number | undefined): number => {
	if (ackedAt === undefined) {
		return 0;
	}
	return Math.floor((Date.now() - ackedAt) / MS_PER_SECOND);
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

export { elapsedSince, isAssigned, unjudgedIn, verdictsOf };
