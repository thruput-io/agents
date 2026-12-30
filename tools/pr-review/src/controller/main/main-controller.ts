import { Effect } from "effect";
import type {
	AgentReconciler,
	AgentsProvider,
	ChangePersistence,
	ContextPersistence,
	ContextSelection,
	DirectoryPath,
	Governance,
	Host,
	HostError,
	LedgerPersistence,
	NotReviewable,
	NotStarted,
	NotValid,
	PackagedChange,
	PreparedReview,
	ReviewThreads,
	Rule,
	Session,
	ThreadPersistence,
	ThreadReconciliation,
	UnknownFormat,
} from "../../domain/index.ts";

interface MainPorts {
	readonly host: Host;
	readonly changes: ChangePersistence;
	readonly contexts: ContextPersistence;
	readonly ledgers: LedgerPersistence;
	readonly threads: ThreadPersistence;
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

const prepareSaved = (
	saved: Session,
	ports: MainPorts,
): Effect.Effect<PreparedReview, NotValid> =>
	ports.changes
		.read(saved)
		.pipe(
			Effect.flatMap((surface) =>
				ports.threads
					.read(saved)
					.pipe(Effect.map((threads) => surface.preparedFor(saved, threads))),
			),
		);

class MainController {
	private readonly ports: MainPorts;

	private constructor(ports: MainPorts) {
		this.ports = ports;
		Object.freeze(this);
	}

	static over(ports: MainPorts): MainController {
		return new MainController(ports);
	}

	prepare(
		session: Session,
	): Effect.Effect<PreparedReview, NotReviewable | NotValid> {
		return this.ports.host.getChange(session.targetUrl()).pipe(
			Effect.flatMap((packaged: PackagedChange) =>
				this.ports.changes.write(session, packaged),
			),
			Effect.flatMap((saved: Session) => prepareSaved(saved, this.ports)),
		);
	}

	reconcile(
		session: Session,
		request: ThreadReconciliation,
	): Effect.Effect<ReviewThreads, NotValid | HostError | UnknownFormat> {
		return this.ports.threads.read(session).pipe(
			Effect.flatMap((threads: ReviewThreads) =>
				request.reconcileIn(threads, session, this.ports.host),
			),
			Effect.flatMap((next: ReviewThreads) =>
				this.ports.threads.write(session, next),
			),
		);
	}

	dispatch(
		session: Session,
		selection: ContextSelection,
		agentsProvider: AgentsProvider,
	): Effect.Effect<Session, NotValid | NotStarted> {
		return this.ports.threads.read(session).pipe(
			Effect.flatMap((threads: ReviewThreads) =>
				threads.ensureReadyForDispatch(),
			),
			Effect.flatMap(() => this.ports.contexts.write(session, selection)),
			Effect.flatMap(() =>
				spawnProbes(session, agentsProvider, this.ports.governance),
			),
		);
	}

	status(
		session: Session,
	): Effect.Effect<readonly [DirectoryPath, readonly Rule[]], NotValid> {
		const probes = this.ports.governance.probes();
		return this.ports.ledgers.readAll(session).pipe(
			Effect.flatMap((unjudged) => {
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
					.pipe(Effect.as([session.directory(), unjudged] as const));
			}),
		);
	}
}

export { MainController };
