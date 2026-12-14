import { Effect } from "effect";
import type {
	Agent,
	ChangeUnpacker,
	Host,
	HostError,
	NotReviewable,
	NotStarted,
	PackagedChange,
	Persistence,
	PostingState,
	Probe,
	ProbesFile,
	Rule,
	Rules,
	TargetUrl,
	ValidatedWorkdir,
	Verdict,
	Workdir,
	WorkdirFailed,
} from "../../domain/index.ts";

interface MainPorts {
	readonly host: Host;
	readonly unpacker: ChangeUnpacker;
	readonly workdirOf: (directory: string) => Workdir;
	readonly persistence: Persistence;
	readonly agent: Agent;
}

const remainingFor = (
	probe: Probe,
	rules: Rules,
	verdicts: readonly Verdict[],
): readonly Rule[] =>
	rules.rules.filter(
		(rule) =>
			rule.group === probe &&
			!verdicts.some((entry) => entry.ruleId === rule.id),
	);

const unjudgedFor = (
	probe: Probe,
	rules: Rules,
	workdir: ValidatedWorkdir,
): Effect.Effect<readonly Rule[]> =>
	workdir
		.probe(probe)
		.ledger()
		.verdicts()
		.pipe(Effect.map((verdicts) => remainingFor(probe, rules, verdicts)));

class MainController {
	private readonly ports: MainPorts;

	private constructor(ports: MainPorts) {
		this.ports = ports;
	}

	static over(ports: MainPorts): MainController {
		return new MainController(ports);
	}

	private spawnAll(
		sessionDir: string,
	): Effect.Effect<readonly [string, readonly Rule[]], NotStarted> {
		return Effect.promise(() =>
			Promise.all([
				this.ports.persistence.readProbes(),
				this.ports.persistence.readRules(),
			]),
		).pipe(
			Effect.flatMap(([probes, rules]) =>
				this.spawnProbes(sessionDir, probes, rules),
			),
		);
	}

	private spawnProbes(
		sessionDir: string,
		probes: ProbesFile,
		rules: Rules,
	): Effect.Effect<readonly [string, readonly Rule[]], NotStarted> {
		return Effect.forEach(probes.probes, ({ id }) =>
			this.ports.agent.spawn(id),
		).pipe(
			Effect.map((): readonly [string, readonly Rule[]] => [
				sessionDir,
				rules.rules,
			]),
		);
	}

	prepare(
		url: TargetUrl,
		directory: string,
	): Effect.Effect<
		readonly [string, readonly Rule[]],
		NotReviewable | NotStarted | WorkdirFailed
	> {
		return this.ports.host.canHandle(url).pipe(
			Effect.flatMap(
				(handled: TargetUrl): Effect.Effect<PackagedChange, NotReviewable> =>
					this.ports.host.getChange(handled),
			),
			Effect.flatMap(
				(
					packaged: PackagedChange,
				): Effect.Effect<
					readonly [string, ValidatedWorkdir],
					HostError | WorkdirFailed
				> => this.ports.unpacker.unpack(packaged, directory),
			),
			Effect.flatMap(([sessionDir]: readonly [string, ValidatedWorkdir]) =>
				this.spawnAll(sessionDir),
			),
		);
	}

	status(
		directory: string,
	): Effect.Effect<
		readonly [string, readonly Rule[], PostingState],
		WorkdirFailed
	> {
		return Effect.all([
			this.ports.workdirOf(directory).ensure(),
			Effect.promise(() => this.ports.persistence.readRules()),
		]).pipe(
			Effect.flatMap(([workdir, rules]) => {
				const groups = [...new Set(rules.rules.map((rule) => rule.group))];
				return Effect.all([
					workdir.review(),
					Effect.forEach(groups, (probe) => unjudgedFor(probe, rules, workdir)),
				]).pipe(
					Effect.map(
						([[, posting], remaining]): readonly [
							string,
							readonly Rule[],
							PostingState,
						] => [directory, remaining.flat(), posting],
					),
				);
			}),
		);
	}
}

export { MainController };
