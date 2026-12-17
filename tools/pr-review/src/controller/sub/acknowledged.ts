import { Effect } from "effect";
import type {
	Ledger,
	LedgerPersistence,
	NotAcknowledged,
	NotValid,
	Probe,
	Session,
} from "../../domain/index.ts";

const requireAcknowledged = (
	ledgers: LedgerPersistence,
	[probe, session]: readonly [Probe, Session],
): Effect.Effect<Ledger, NotValid | NotAcknowledged> =>
	ledgers
		.read(session)
		.pipe(Effect.flatMap((ledger) => ledger.acknowledged(probe)));

export { requireAcknowledged };
