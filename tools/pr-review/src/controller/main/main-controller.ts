import { Effect } from "effect";
import type {
	AgentReconciler,
	AgentsProvider,
	DirectoryPath,
	Governance,
	Host,
	LedgerPersistence,
	NotReviewable,
	NotStarted,
	NotValid,
	PackagedChange,
	Posting,
	Rule,
	SurfacePersistence,
	TargetUrl,
	WorkdirFailed,
} from "../../domain/index.ts";

interface MainPorts {
	readonly host: Host;
	readonly surfaces: SurfacePersistence;
	readonly ledgers: LedgerPersistence;
	readonly governance: Governance;
	readonly reconciler: AgentReconciler;
}

const spawnProbes = (
	sessionDir: DirectoryPath,
	agentsProvider: AgentsProvider,
	governance: Governance,
): Effect.Effect<readonly [DirectoryPath, readonly Rule[]], NotStarted> => {
	const probes = governance.probes();
	const agents = agentsProvider.forSession(sessionDir, probes.maxTimeSeconds());
	return Effect.forEach(probes.launchTargets(), ([id, permissions, model]) =>
		agents.spawn(id, permissions, model),
	).pipe(
		Effect.map((): readonly [DirectoryPath, readonly Rule[]] => [
			sessionDir,
			governance.rules().rules,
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

	prepare(
		url: TargetUrl,
		directory: DirectoryPath,
		agentsProvider: AgentsProvider,
	): Effect.Effect<
		readonly [DirectoryPath, readonly Rule[]],
		NotReviewable | NotStarted | NotValid | WorkdirFailed
	> {
		return this.ports.host.getChange(url).pipe(
			Effect.flatMap((packaged: PackagedChange) =>
				this.ports.surfaces
					.write(directory, packaged)
					.pipe(
						Effect.flatMap((sessionDir: DirectoryPath) =>
							this.ports.ledgers
								.write(sessionDir, packaged.ledger())
								.pipe(Effect.as(sessionDir)),
						),
					),
			),
			Effect.flatMap((sessionDir: DirectoryPath) =>
				spawnProbes(sessionDir, agentsProvider, this.ports.governance),
			),
		);
	}

	status(
		directory: DirectoryPath,
	): Effect.Effect<
		readonly [DirectoryPath, readonly Rule[], Posting],
		NotValid
	> {
		const rules = this.ports.governance.rules();
		const probes = this.ports.governance.probes();
		return this.ports.ledgers.read(directory).pipe(
			Effect.flatMap((ledger) => {
				const unjudged = ledger.unjudged(rules);
				const pendingGroups = new Set(unjudged.map((r) => r.group));
				const pendingProbes = probes
					.launchTargets()
					.map(([id]) => id)
					.filter((id) => pendingGroups.has(id));
				return this.ports.reconciler
					.reconcile(directory, pendingProbes, probes.maxTimeSeconds())
					.pipe(Effect.as([directory, unjudged, ledger.posting()] as const));
			}),
		);
	}
}

export { MainController };
