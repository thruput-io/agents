import { Effect } from "effect";
import type {
	DirectoryPath,
	Ledger,
	LedgerPersistence,
	NotAcknowledged,
	NotValid,
	Probe,
} from "../../domain/index.ts";

const requireAcknowledged = (
	ledgers: LedgerPersistence,
	[probe, directory]: readonly [Probe, DirectoryPath],
): Effect.Effect<Ledger, NotValid | NotAcknowledged> =>
	ledgers
		.read(directory)
		.pipe(Effect.flatMap((ledger) => ledger.acknowledged(probe)));

export { requireAcknowledged };
