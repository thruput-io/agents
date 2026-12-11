import type { Effect } from "effect";
import type { HostError, WorkdirFailed } from "./errors.ts";
import type { PackagedChange } from "./packaged-change.ts";
import type { ValidatedWorkdir } from "./validated-workdir.ts";

interface ChangeUnpacker {
	unpack: (
		packaged: PackagedChange,
		directory: string,
	) => Effect.Effect<
		readonly [string, ValidatedWorkdir],
		HostError | WorkdirFailed
	>;
}

export type { ChangeUnpacker };
