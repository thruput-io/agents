import { Effect } from "effect";
import type {
	Governance,
	GovernanceEntry,
	Instructions,
	LedgerPersistence,
	NotDefined,
	NotValid,
	Probe,
	Rule,
	Session,
	Term,
} from "../../domain/index.ts";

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

	instructions([probe, session]: readonly [Probe, Session]): Effect.Effect<
		Instructions,
		NotValid
	> {
		return Effect.succeed(
			this.ports.governance
				.probes()
				.instructionsFor(probe, session.directory(), this.ports.usage),
		);
	}

	rules([probe]: readonly [Probe, Session]): Effect.Effect<
		readonly Rule[],
		NotValid
	> {
		return Effect.succeed(this.ports.governance.rulesFor(probe));
	}

	define(term: Term): Effect.Effect<GovernanceEntry, NotDefined> {
		return this.ports.governance.define(term);
	}
}

export { BriefingController };
