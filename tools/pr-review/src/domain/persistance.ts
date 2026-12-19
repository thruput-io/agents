import type { Effect } from "effect";
import type { DirectoryPath } from "./directory-path.ts";
import type { HostError, NotValid, WorkdirFailed } from "./errors.ts";
import type { Ledger } from "./ledger.ts";
import type { PackagedChange } from "./packaged-change.ts";
import type { Surface } from "./surface.ts";

interface Persistence<
	ReadValue,
	WriteValue = ReadValue,
	Written = ReadValue,
	ReadErr = NotValid,
	WriteErr = NotValid,
> {
	readonly read: (dir: DirectoryPath) => Effect.Effect<ReadValue, ReadErr>;
	readonly write: (
		dir: DirectoryPath,
		value: WriteValue,
	) => Effect.Effect<Written, WriteErr>;
}

type LedgerPersistence = Persistence<Ledger>;
type SurfacePersistence = Persistence<
	Surface,
	PackagedChange,
	DirectoryPath,
	NotValid,
	HostError | WorkdirFailed
>;

export type { LedgerPersistence, SurfacePersistence };
