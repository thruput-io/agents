import { Effect } from "effect";
import type {
	DirectoryPath,
	Governance,
	Host,
	Ledger,
	LedgerPersistence,
	NotAcknowledged,
	NotAssigned,
	NotValid,
	Probe,
	ProbeStanding,
	Session,
	SubAgent,
	SurfacePersistence,
	Verdict,
} from "../../domain/index.ts";
import { requireAcknowledged } from "./acknowledged.ts";

interface ProgressPorts {
	readonly ledgers: LedgerPersistence;
	readonly surfaces: SurfacePersistence;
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
		ProbeStanding,
		NotValid
	> {
		const rules = this.ports.governance.rules();
		const maxTime = this.ports.governance.probes().maxTimeSeconds();
		return this.ports.ledgers.read(session).pipe(
			Effect.flatMap((ledger) =>
				this.ports.ledgers.write(
					session,
					ledger.acknowledge(probe, Date.now()),
				),
			),
			Effect.map((saved) => saved.status(probe, rules, maxTime)),
		);
	}

	private submitReport(
		session: Session,
		ledger: Ledger,
	): Effect.Effect<void, NotValid> {
		return this.ports.host.postReport(ledger.target(), ledger.verdicts()).pipe(
			Effect.matchEffect({
				onSuccess: () => this.ports.ledgers.write(session, ledger.posted()),
				onFailure: () => this.ports.ledgers.write(session, ledger.failed()),
			}),
			Effect.asVoid,
		);
	}

	private finishProbe(
		[probe, session]: readonly [Probe, Session],
		saved: Ledger,
	): Effect.Effect<ProbeStanding, NotValid> {
		const rules = this.ports.governance.rules();
		const maxTime = this.ports.governance.probes().maxTimeSeconds();
		const standing = saved.status(probe, rules, maxTime);
		if (standing.remaining().length > 0) {
			return Effect.succeed(standing);
		}
		return this.ports
			.subAgentOf(probe, session.directory())
			.terminate()
			.pipe(
				Effect.flatMap(() => this.ports.ledgers.read(session)),
				Effect.flatMap((latest) => {
					if (latest.unjudged(rules).length > 0) {
						return Effect.void;
					}
					return latest.whenNotPosted(() => this.submitReport(session, latest));
				}),
				Effect.as(standing),
			);
	}

	report(
		[probe, session]: readonly [Probe, Session],
		verdict: Verdict,
	): Effect.Effect<ProbeStanding, NotAcknowledged | NotAssigned | NotValid> {
		const rules = this.ports.governance.rules();
		return requireAcknowledged(this.ports.ledgers, [probe, session]).pipe(
			Effect.flatMap((ledger) =>
				this.ports.surfaces.read(session).pipe(
					Effect.flatMap((surface) => surface.verify(verdict)),
					Effect.flatMap(() => ledger.report(probe, verdict, rules)),
					Effect.flatMap((next) => this.ports.ledgers.write(session, next)),
					Effect.flatMap((saved) => this.finishProbe([probe, session], saved)),
				),
			),
		);
	}
}

export { ProgressController };
