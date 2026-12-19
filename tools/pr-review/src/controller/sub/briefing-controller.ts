import { Effect } from "effect";
import type {
	DirectoryPath,
	Governance,
	GovernanceEntry,
	Instructions,
	LedgerPersistence,
	NotAcknowledged,
	NotDefined,
	NotValid,
	Probe,
	Rule,
	Term,
} from "../../domain/index.ts";
import { requireAcknowledged } from "./acknowledged.ts";

interface BriefingPorts {
	readonly ledgers: LedgerPersistence;
	readonly governance: Governance;
	readonly usage: readonly string[];
}

class BriefingController {
	private readonly ports: BriefingPorts;

	private constructor(ports: BriefingPorts) {
		this.ports = ports;
	}

	static over(ports: BriefingPorts): BriefingController {
		return new BriefingController(ports);
	}

	instructions([probe, directory]: readonly [
		Probe,
		DirectoryPath,
	]): Effect.Effect<Instructions, NotValid> {
		return this.ports.ledgers
			.read(directory)
			.pipe(
				Effect.map(() =>
					this.ports.governance
						.probes()
						.instructionsFor(probe, directory, this.ports.usage),
				),
			);
	}

	rules(
		target: readonly [Probe, DirectoryPath],
	): Effect.Effect<readonly Rule[], NotValid | NotAcknowledged> {
		const [probe] = target;
		return requireAcknowledged(this.ports.ledgers, target).pipe(
			Effect.map(() => this.ports.governance.rulesFor(probe)),
		);
	}

	define(term: Term): Effect.Effect<GovernanceEntry, NotDefined> {
		return this.ports.governance.define(term);
	}
}

export { BriefingController };
