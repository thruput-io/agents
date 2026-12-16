import { Effect } from "effect";
import type {
	AgentsProvider,
	ChangeUnpacker,
	Host,
	HostError,
	NotReviewable,
	NotStarted,
	NotValid,
	PackagedChange,
	Persistence,
	Posting,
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

const spawnProbes = (
	[sessionDir, workdir]: readonly [string, ValidatedWorkdir],
	agentsProvider: AgentsProvider,
	[probes, rules]: readonly [ProbesFile, Rules],
): Effect.Effect<readonly [string, readonly Rule[]], NotStarted> => {
	const agents = agentsProvider.forSession(sessionDir, probes.maxTimeSeconds);
	return Effect.forEach(probes.probes, (entry) =>
		workdir.probe(entry.id).launch(probes, agents),
	).pipe(
		Effect.map((): readonly [string, readonly Rule[]] => [
			sessionDir,
			rules.rules,
		]),
	);
};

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
		workdir: ValidatedWorkdir,
		agentsProvider: AgentsProvider,
	): Effect.Effect<readonly [string, readonly Rule[]], NotStarted> {
		return Effect.promise(() =>
			Promise.all([
				this.ports.persistence.readProbes(),
				this.ports.persistence.readRules(),
			]),
		).pipe(
			Effect.flatMap((loaded) =>
				spawnProbes([sessionDir, workdir], agentsProvider, loaded),
			),
		);
	}

	prepare(
		url: TargetUrl,
		directory: string,
		agentsProvider: AgentsProvider,
	): Effect.Effect<
		readonly [string, readonly Rule[]],
		NotReviewable | NotStarted | WorkdirFailed
	> {
		return this.ports
			.workdirOf(directory)
			.ensure()
			.pipe(
				Effect.flatMap(() => this.ports.host.canHandle(url)),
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
				Effect.flatMap(
					([sessionDir, workdir]: readonly [string, ValidatedWorkdir]) =>
						this.spawnAll(sessionDir, workdir, agentsProvider),
				),
			);
	}

	status(
		directory: string,
	): Effect.Effect<readonly [string, readonly Rule[], Posting], NotValid> {
		return Effect.all([
			this.ports.workdirOf(directory).open(),
			Effect.promise(() => this.ports.persistence.readRules()),
		]).pipe(
			Effect.flatMap(([workdir, rules]) => {
				const groups = [...new Set(rules.rules.map((rule) => rule.group))];
				return Effect.all([
					Effect.forEach(groups, (probe) => unjudgedFor(probe, rules, workdir)),
					workdir.review(),
				]).pipe(
					Effect.map(
						([remaining, [, posting]]): readonly [
							string,
							readonly Rule[],
							Posting,
						] => [directory, remaining.flat(), posting],
					),
				);
			}),
		);
	}
}

export { MainController };
