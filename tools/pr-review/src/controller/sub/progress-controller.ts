import { Effect } from "effect";
import type {
	Agent,
	NotAcknowledged,
	NotAssigned,
	Persistence,
	Probe,
	Rule,
	Rules,
	ValidatedWorkdir,
	Verdict,
	Workdir,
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

const writeVerdict = (
	workdir: ValidatedWorkdir,
	[probe, verdict]: readonly [Probe, Verdict],
	rules: Rules,
): Effect.Effect<readonly Rule[], NotAcknowledged | NotAssigned> => {
	const probeDir = workdir.probe(probe);
	return probeDir.assign(verdict, rules).pipe(
		Effect.flatMap((assigned) => probeDir.ledger().report(assigned)),
		Effect.map(({ verdicts }) => unjudged(probe, rules, verdicts)),
	);
};

class ProgressController {
	private readonly workdirOf: (directory: string) => Workdir;
	private readonly persistence: Persistence;
	private readonly agent: Agent;

	private constructor(
		workdirOf: (directory: string) => Workdir,
		persistence: Persistence,
		agent: Agent,
	) {
		this.workdirOf = workdirOf;
		this.persistence = persistence;
		this.agent = agent;
	}

	static over(
		workdirOf: (directory: string) => Workdir,
		persistence: Persistence,
		agent: Agent,
	): ProgressController {
		return new ProgressController(workdirOf, persistence, agent);
	}

	private remainingRules(
		probe: Probe,
		verdicts: readonly Verdict[],
	): Effect.Effect<readonly Rule[]> {
		return Effect.promise(() => this.persistence.readRules()).pipe(
			Effect.map((rules) => unjudged(probe, rules, verdicts)),
		);
	}

	ack([probe, directory]: readonly [Probe, string]): Effect.Effect<
		readonly Rule[]
	> {
		return this.workdirOf(directory)
			.ensure()
			.pipe(
				Effect.orDie,
				Effect.flatMap((workdir: ValidatedWorkdir) => {
					const ledger = workdir.probe(probe).ledger();
					return ledger.read().pipe(
						Effect.catch(() => ledger.init()),
						Effect.orDie,
						Effect.flatMap(({ verdicts }) =>
							this.remainingRules(probe, verdicts),
						),
					);
				}),
			);
	}

	private finishIfDone(
		probe: Probe,
		remaining: readonly Rule[],
	): Effect.Effect<readonly Rule[]> {
		if (remaining.length > 0) {
			return Effect.succeed(remaining);
		}
		return this.agent.terminate(probe).pipe(Effect.map(() => remaining));
	}

	private recordVerdict(
		workdir: ValidatedWorkdir,
		probe: Probe,
		verdict: Verdict,
	): Effect.Effect<readonly Rule[], NotAcknowledged | NotAssigned> {
		const ledger = workdir.probe(probe).ledger();
		return ledger.acknowledged().pipe(
			Effect.flatMap(() => Effect.promise(() => this.persistence.readRules())),
			Effect.flatMap((rules) => writeVerdict(workdir, [probe, verdict], rules)),
			Effect.flatMap((remaining) => this.finishIfDone(probe, remaining)),
		);
	}

	report(
		[probe, directory]: readonly [Probe, string],
		verdict: Verdict,
	): Effect.Effect<readonly Rule[], NotAcknowledged | NotAssigned> {
		return this.workdirOf(directory)
			.ensure()
			.pipe(
				Effect.orDie,
				Effect.flatMap((workdir: ValidatedWorkdir) =>
					this.recordVerdict(workdir, probe, verdict),
				),
			);
	}
}

export { ProgressController };
