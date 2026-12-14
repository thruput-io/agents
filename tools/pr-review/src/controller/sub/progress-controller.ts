import { Effect } from "effect";
import type {
	Agent,
	Host,
	NotAcknowledged,
	NotAssigned,
	NotValid,
	Pages,
	Persistence,
	PostingState,
	Probe,
	Rule,
	Rules,
	TargetUrl,
	ValidatedWorkdir,
	Verdict,
	Workdir,
} from "../../domain/index.ts";
import { allStanding, unjudged } from "../common/standing.ts";

interface ProgressPorts {
	readonly workdirOf: (directory: string) => Workdir;
	readonly pagesOf: (directory: string) => Pages;
	readonly persistence: Persistence;
	readonly agent: Agent;
	readonly host: Host;
}

const POSTED: PostingState = "posted";
const FAILED: PostingState = "failed";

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
	private readonly ports: ProgressPorts;

	private constructor(ports: ProgressPorts) {
		this.ports = ports;
	}

	static over(ports: ProgressPorts): ProgressController {
		return new ProgressController(ports);
	}

	private remainingRules(
		probe: Probe,
		verdicts: readonly Verdict[],
	): Effect.Effect<readonly Rule[]> {
		return Effect.promise(() => this.ports.persistence.readRules()).pipe(
			Effect.map((rules) => unjudged(probe, rules, verdicts)),
		);
	}

	ack([probe, directory]: readonly [Probe, string]): Effect.Effect<
		readonly Rule[]
	> {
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
							this.remainingRules(probe, verdicts),
						),
					);
				}),
			);
	}

	private postOutcome(
		workdir: ValidatedWorkdir,
		[target, current]: readonly [TargetUrl, PostingState],
		verdicts: readonly Verdict[],
	): Effect.Effect<void> {
		if (current === POSTED) {
			return Effect.void;
		}
		return this.ports.host.postReport(target, verdicts).pipe(
			Effect.map((): PostingState => POSTED),
			Effect.catch(() => Effect.succeed(FAILED)),
			Effect.flatMap((posting) => workdir.saveReview(target, posting)),
			Effect.orDie,
			Effect.asVoid,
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
				return workdir.review().pipe(
					Effect.orDie,
					Effect.flatMap((standing) =>
						this.postOutcome(workdir, standing, verdicts),
					),
				);
			}),
		);
	}

	private finishIfDone(
		workdir: ValidatedWorkdir,
		[probe, rules]: readonly [Probe, Rules],
		remaining: readonly Rule[],
	): Effect.Effect<readonly Rule[]> {
		if (remaining.length > 0) {
			return Effect.succeed(remaining);
		}
		return this.postIfComplete(workdir, rules).pipe(
			Effect.flatMap(() => this.ports.agent.terminate(probe)),
			Effect.map(() => remaining),
		);
	}

	private recordVerdict(
		workdir: ValidatedWorkdir,
		[probe, directory]: readonly [Probe, string],
		verdict: Verdict,
	): Effect.Effect<readonly Rule[], NotValid | NotAcknowledged | NotAssigned> {
		const ledger = workdir.probe(probe).ledger();
		return ledger.acknowledged().pipe(
			Effect.flatMap(() =>
				Effect.all([
					this.ports.pagesOf(directory).onSurface(verdict),
					Effect.promise(() => this.ports.persistence.readRules()),
				]),
			),
			Effect.flatMap(([checked, rules]) =>
				writeVerdict(workdir, [probe, checked], rules).pipe(
					Effect.flatMap((remaining) =>
						this.finishIfDone(workdir, [probe, rules], remaining),
					),
				),
			),
		);
	}

	report(
		[probe, directory]: readonly [Probe, string],
		verdict: Verdict,
	): Effect.Effect<readonly Rule[], NotValid | NotAcknowledged | NotAssigned> {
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
