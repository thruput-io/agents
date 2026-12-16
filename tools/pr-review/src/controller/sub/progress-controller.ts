import { Effect } from "effect";
import type {
	Host,
	NotAcknowledged,
	NotAssigned,
	NotValid,
	Pages,
	Persistence,
	Probe,
	ProbeStanding,
	ProbesFile,
	Rule,
	Rules,
	SubAgent,
	ValidatedWorkdir,
	Verdict,
	Workdir,
} from "../../domain/index.ts";
import { allStanding, unjudged } from "../common/standing.ts";

interface ProgressPorts {
	readonly workdirOf: (directory: string) => Workdir;
	readonly pagesOf: (directory: string) => Pages;
	readonly persistence: Persistence;
	readonly subAgentOf: (probe: Probe, directory: string) => SubAgent;
	readonly host: Host;
}

const totalFor = (probe: Probe, rules: Rules): number =>
	rules.rules.filter((rule) => rule.group === probe).length;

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

const standingFor = (
	workdir: ValidatedWorkdir,
	probe: Probe,
	[remaining, rules, probes]: readonly [readonly Rule[], Rules, ProbesFile],
): Effect.Effect<ProbeStanding> =>
	workdir
		.probe(probe)
		.ledger()
		.standing(remaining, totalFor(probe, rules), probes.maxTimeSeconds);

class ProgressController {
	private readonly ports: ProgressPorts;

	private constructor(ports: ProgressPorts) {
		this.ports = ports;
	}

	static over(ports: ProgressPorts): ProgressController {
		return new ProgressController(ports);
	}

	private ackStanding(
		workdir: ValidatedWorkdir,
		probe: Probe,
		verdicts: readonly Verdict[],
	): Effect.Effect<ProbeStanding> {
		return Effect.promise(() =>
			Promise.all([
				this.ports.persistence.readRules(),
				this.ports.persistence.readProbes(),
			]),
		).pipe(
			Effect.flatMap(([rules, probes]) =>
				standingFor(workdir, probe, [
					unjudged(probe, rules, verdicts),
					rules,
					probes,
				]),
			),
		);
	}

	ack([probe, directory]: readonly [
		Probe,
		string,
	]): Effect.Effect<ProbeStanding> {
		return this.ports
			.workdirOf(directory)
			.ensure()
			.pipe(
				Effect.orDie,
				Effect.flatMap((workdir: ValidatedWorkdir) => {
					const ledger = workdir.probe(probe).ledger();
					return ledger.read().pipe(
						Effect.catch(() => ledger.init()),
						Effect.orDie,
						Effect.flatMap(({ verdicts }) =>
							this.ackStanding(workdir, probe, verdicts),
						),
					);
				}),
			);
	}

	private postIfComplete(
		workdir: ValidatedWorkdir,
		rules: Rules,
	): Effect.Effect<void> {
		return allStanding(workdir, rules).pipe(
			Effect.flatMap(([missing, verdicts]) => {
				if (missing.length > 0) {
					return Effect.void;
				}
				return workdir.target().pipe(
					Effect.orDie,
					Effect.flatMap((target) =>
						this.ports.host.postReport(target, verdicts),
					),
					Effect.catch(() => Effect.void),
					Effect.asVoid,
				);
			}),
		);
	}

	private finishIfDone(
		workdir: ValidatedWorkdir,
		[probe, directory, rules, probes]: readonly [
			Probe,
			string,
			Rules,
			ProbesFile,
		],
		remaining: readonly Rule[],
	): Effect.Effect<ProbeStanding> {
		const build = (): Effect.Effect<ProbeStanding> =>
			standingFor(workdir, probe, [remaining, rules, probes]);
		if (remaining.length > 0) {
			return build();
		}
		return this.postIfComplete(workdir, rules).pipe(
			Effect.flatMap(() => this.ports.subAgentOf(probe, directory).terminate()),
			Effect.flatMap(build),
		);
	}

	private recordVerdict(
		workdir: ValidatedWorkdir,
		[probe, directory]: readonly [Probe, string],
		verdict: Verdict,
	): Effect.Effect<ProbeStanding, NotValid | NotAcknowledged | NotAssigned> {
		const ledger = workdir.probe(probe).ledger();
		return ledger.acknowledged().pipe(
			Effect.flatMap(() =>
				Effect.all([
					this.ports.pagesOf(directory).onSurface(verdict),
					Effect.promise(() => this.ports.persistence.readRules()),
					Effect.promise(() => this.ports.persistence.readProbes()),
				]),
			),
			Effect.flatMap(([checked, rules, probes]) =>
				writeVerdict(workdir, [probe, checked], rules).pipe(
					Effect.flatMap((remaining) =>
						this.finishIfDone(
							workdir,
							[probe, directory, rules, probes],
							remaining,
						),
					),
				),
			),
		);
	}

	report(
		[probe, directory]: readonly [Probe, string],
		verdict: Verdict,
	): Effect.Effect<ProbeStanding, NotValid | NotAcknowledged | NotAssigned> {
		return this.ports
			.workdirOf(directory)
			.ensure()
			.pipe(
				Effect.orDie,
				Effect.flatMap((workdir: ValidatedWorkdir) =>
					this.recordVerdict(workdir, [probe, directory], verdict),
				),
			);
	}
}

export { ProgressController };
