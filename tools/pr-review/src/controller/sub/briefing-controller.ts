import { Effect } from "effect";
import type {
	GovernanceEntry,
	Instructions,
	NotAcknowledged,
	NotDefined,
	Persistence,
	Probe,
	ProbesFile,
	Rule,
	Term,
	ValidatedWorkdir,
	Workdir,
} from "../../domain/index.ts";

class BriefingController {
	private readonly workdirOf: (directory: string) => Workdir;
	private readonly persistence: Persistence;
	private readonly usage: readonly string[];

	private constructor(
		workdirOf: (directory: string) => Workdir,
		persistence: Persistence,
		usage: readonly string[],
	) {
		this.workdirOf = workdirOf;
		this.persistence = persistence;
		this.usage = usage;
	}

	static over(
		workdirOf: (directory: string) => Workdir,
		persistence: Persistence,
		usage: readonly string[],
	): BriefingController {
		return new BriefingController(workdirOf, persistence, usage);
	}

	instructions([probe, directory]: readonly [
		Probe,
		string,
	]): Effect.Effect<Instructions> {
		return Effect.all([
			this.workdirOf(directory).ensure().pipe(Effect.orDie),
			Effect.promise(() => this.persistence.readProbes()),
		]).pipe(
			Effect.map(([workdir, probes]: readonly [ValidatedWorkdir, ProbesFile]) =>
				workdir.probe(probe).instructions(probes, this.usage),
			),
		);
	}

	rules([probe, directory]: readonly [Probe, string]): Effect.Effect<
		readonly Rule[],
		NotAcknowledged
	> {
		return this.workdirOf(directory)
			.ensure()
			.pipe(
				Effect.orDie,
				Effect.flatMap((workdir: ValidatedWorkdir) =>
					workdir.probe(probe).ledger().acknowledged(),
				),
				Effect.flatMap(() =>
					Effect.promise(() => this.persistence.readRules()),
				),
				Effect.map((rules) =>
					rules.rules.filter((rule) => rule.group === probe),
				),
			);
	}

	define(term: Term): Effect.Effect<GovernanceEntry, NotDefined> {
		return Effect.promise(() =>
			Promise.all([
				this.persistence.readRules(),
				this.persistence.readPrinciples(),
				this.persistence.readRationales(),
				this.persistence.readDefinitions(),
			]),
		).pipe(Effect.flatMap((sources) => term.definitionIn(sources)));
	}
}

export { BriefingController };
