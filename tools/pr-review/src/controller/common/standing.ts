import { Effect } from "effect";
import type {
	Probe,
	Rule,
	Rules,
	ValidatedWorkdir,
	Verdict,
} from "../../domain/index.ts";

const unjudged = (
	probe: Probe,
	rules: Rules,
	verdicts: readonly Verdict[],
): readonly Rule[] =>
	rules.rules.filter(
		(rule) =>
			rule.group === probe &&
			!verdicts.some((entry) => entry.ruleId === rule.id),
	);

const groupStanding = (
	workdir: ValidatedWorkdir,
	rules: Rules,
	probe: Probe,
): Effect.Effect<readonly [readonly Rule[], readonly Verdict[]]> =>
	workdir
		.probe(probe)
		.ledger()
		.verdicts()
		.pipe(
			Effect.map((verdicts): readonly [readonly Rule[], readonly Verdict[]] => [
				unjudged(probe, rules, verdicts),
				verdicts,
			]),
		);

const allStanding = (
	workdir: ValidatedWorkdir,
	rules: Rules,
): Effect.Effect<readonly [readonly Rule[], readonly Verdict[]]> => {
	const groups = [...new Set(rules.rules.map((rule) => rule.group))];
	return Effect.forEach(groups, (probe) =>
		groupStanding(workdir, rules, probe),
	).pipe(
		Effect.map((entries): readonly [readonly Rule[], readonly Verdict[]] => [
			entries.flatMap(([missing]) => missing),
			entries.flatMap(([, verdicts]) => verdicts),
		]),
	);
};

export { allStanding, unjudged };
