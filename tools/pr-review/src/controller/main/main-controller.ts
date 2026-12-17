import { Effect } from "effect";
import type {
	AgentReconciler,
	AgentsProvider,
	ChangePersistence,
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
	Session,
} from "../../domain/index.ts";

interface MainPorts {
	readonly host: Host;
	readonly changes: ChangePersistence;
	readonly ledgers: LedgerPersistence;
	readonly governance: Governance;
	readonly reconciler: AgentReconciler;
}

const spawnProbes = (
	session: Session,
	agentsProvider: AgentsProvider,
	governance: Governance,
): Effect.Effect<Session, NotStarted> => {
	const probes = governance.probes();
	const agents = agentsProvider.forSession(
		session.directory(),
		probes.maxTimeSeconds(),
	);
	return Effect.forEach(probes.launchTargets(), ([id, permissions, model]) =>
		agents.spawn(id, permissions, model),
	).pipe(Effect.as(session));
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
		session: Session,
		agentsProvider: AgentsProvider,
	): Effect.Effect<Session, NotReviewable | NotStarted> {
		return this.ports.host.getChange(session.targetUrl()).pipe(
			Effect.flatMap((packaged: PackagedChange) =>
				this.ports.changes.write(session, packaged),
			),
			Effect.flatMap((saved: Session) =>
				spawnProbes(saved, agentsProvider, this.ports.governance),
			),
		);
	}

	status(
		session: Session,
	): Effect.Effect<
		readonly [DirectoryPath, readonly Rule[], Posting],
		NotValid
	> {
		const rules = this.ports.governance.rules();
		const probes = this.ports.governance.probes();
		return this.ports.ledgers.read(session).pipe(
			Effect.flatMap((ledger) => {
				const unjudged = ledger.unjudged(rules);
				const pendingGroups = new Set(unjudged.map((r) => r.group));
				const pendingProbes = probes
					.launchTargets()
					.map(([id]) => id)
					.filter((id) => pendingGroups.has(id));
				return this.ports.reconciler
					.reconcile(
						session.directory(),
						pendingProbes,
						probes.maxTimeSeconds(),
					)
					.pipe(
						Effect.as([
							session.directory(),
							unjudged,
							ledger.posting(),
						] as const),
					);
			}),
		);
	}
}

export { MainController };
