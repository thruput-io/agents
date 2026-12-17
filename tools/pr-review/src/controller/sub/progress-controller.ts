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

	ack([probe, directory]: readonly [Probe, DirectoryPath]): Effect.Effect<
		ProbeStanding,
		NotValid
	> {
		const rules = this.ports.governance.rules();
		const maxTime = this.ports.governance.probes().maxTimeSeconds();
		return this.ports.ledgers.read(directory).pipe(
			Effect.flatMap((ledger) =>
				this.ports.ledgers.write(
					directory,
					ledger.acknowledge(probe, Date.now()),
				),
			),
			Effect.map((saved) => saved.status(probe, rules, maxTime)),
		);
	}

	private submitReport(
		directory: DirectoryPath,
		ledger: Ledger,
	): Effect.Effect<void, NotValid> {
		return this.ports.host.postReport(ledger.target(), ledger.verdicts()).pipe(
			Effect.matchEffect({
				onSuccess: () => this.ports.ledgers.write(directory, ledger.posted()),
				onFailure: () => this.ports.ledgers.write(directory, ledger.failed()),
			}),
			Effect.asVoid,
		);
	}

	private finishProbe(
		[probe, directory]: readonly [Probe, DirectoryPath],
		saved: Ledger,
	): Effect.Effect<ProbeStanding, NotValid> {
		const rules = this.ports.governance.rules();
		const maxTime = this.ports.governance.probes().maxTimeSeconds();
		const standing = saved.status(probe, rules, maxTime);
		if (standing.remaining().length > 0) {
			return Effect.succeed(standing);
		}
		return this.ports
			.subAgentOf(probe, directory)
			.terminate()
			.pipe(
				Effect.flatMap(() => this.ports.ledgers.read(directory)),
				Effect.flatMap((latest) => {
					if (latest.unjudged(rules).length > 0) {
						return Effect.void;
					}
					return latest.whenNotPosted(() =>
						this.submitReport(directory, latest),
					);
				}),
				Effect.as(standing),
			);
	}

	report(
		[probe, directory]: readonly [Probe, DirectoryPath],
		verdict: Verdict,
	): Effect.Effect<ProbeStanding, NotAcknowledged | NotAssigned | NotValid> {
		const rules = this.ports.governance.rules();
		return requireAcknowledged(this.ports.ledgers, [probe, directory]).pipe(
			Effect.flatMap((ledger) =>
				this.ports.surfaces.read(directory).pipe(
					Effect.flatMap((surface) => surface.verify(verdict)),
					Effect.flatMap(() => ledger.report(probe, verdict, rules)),
					Effect.flatMap((next) => this.ports.ledgers.write(directory, next)),
					Effect.flatMap((saved) =>
						this.finishProbe([probe, directory], saved),
					),
				),
			),
		);
	}
}

export { ProgressController };
