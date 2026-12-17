import type { Effect } from "effect";
import type { HostError, NotValid } from "./errors.ts";
import type { Ledger } from "./ledger.ts";
import type { PackagedChange } from "./packaged-change.ts";
import type { Session } from "./session.ts";
import type { Surface } from "./surface.ts";

interface Persistence<
	ReadValue,
	WriteValue = ReadValue,
	Written = ReadValue,
	ReadErr = NotValid,
	WriteErr = NotValid,
> {
	readonly read: (session: Session) => Effect.Effect<ReadValue, ReadErr>;
	readonly write: (
		session: Session,
		value: WriteValue,
	) => Effect.Effect<Written, WriteErr>;
}

type LedgerPersistence = Persistence<Ledger>;
type SurfacePersistence = Persistence<
	Surface,
	PackagedChange,
	Session,
	NotValid,
	HostError
>;

export type { LedgerPersistence, SurfacePersistence };
