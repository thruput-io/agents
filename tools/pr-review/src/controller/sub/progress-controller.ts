import { Effect } from "effect";
import type {
	ChangePersistence,
	DirectoryPath,
	Governance,
	Host,
	HostError,
	Ledger,
	LedgerPersistence,
	NotAssigned,
	NotValid,
	Probe,
	ReportRequest,
	Session,
	SubAgent,
} from "../../domain/index.ts";

interface ProgressPorts {
	readonly ledgers: LedgerPersistence;
	readonly surfaces: ChangePersistence;
	readonly governance: Governance;
	readonly host: Host;
	readonly subAgentOf: (probe: Probe, directory: DirectoryPath) => SubAgent;
}

class ProgressController {
	private readonly ports: ProgressPorts;

	private constructor(ports: ProgressPorts) {
		this.ports = ports;
	}

	static over(ports: ProgressPorts): ProgressController {
		return new ProgressController(ports);
	}

	ack([probe, session]: readonly [Probe, Session]): Effect.Effect<
		readonly [Ledger, number],
		NotValid
	> {
		const maxTime = this.ports.governance.probes().maxTimeSeconds();
		return this.ports
			.subAgentOf(probe, session.directory())
			.acknowledge()
			.pipe(
				Effect.flatMap(() => this.ports.ledgers.readProbe(session, probe)),
				Effect.map((ledger) => [ledger, maxTime] as const),
			);
	}

	private finishProbe(
		[probe, session]: readonly [Probe, Session],
		ledger: Ledger,
	): Effect.Effect<readonly [Ledger, number], NotValid | HostError> {
		const maxTime = this.ports.governance.probes().maxTimeSeconds();
		if (ledger.unjudged().length > 0) {
			return Effect.succeed([ledger, maxTime] as const);
		}
		return this.ports
			.subAgentOf(probe, session.directory())
			.terminate()
			.pipe(
				Effect.flatMap(() => this.ports.ledgers.readAll(session)),
				Effect.flatMap((unjudged) => {
					if (unjudged.length > 0) {
						return Effect.void;
					}
					return this.ports.ledgers.readReview(session).pipe(
						Effect.flatMap((review) =>
							this.ports.host.postReport(session, review),
						),
						Effect.asVoid,
					);
				}),
				Effect.as([ledger, maxTime] as const),
			);
	}

	report(
		[probe, session]: readonly [Probe, Session],
		applyReport: ReportRequest,
	): Effect.Effect<
		readonly [Ledger, number],
		NotAssigned | NotValid | HostError
	> {
		return this.ports.ledgers.readProbe(session, probe).pipe(
			Effect.flatMap((ledger) =>
				this.ports.surfaces.read(session).pipe(
					Effect.flatMap((surface) => applyReport(ledger, surface)),
					Effect.flatMap((next) =>
						this.ports.ledgers.writeProbe(session, next),
					),
					Effect.flatMap((saved) => this.finishProbe([probe, session], saved)),
				),
			),
		);
	}
}

export { ProgressController };
