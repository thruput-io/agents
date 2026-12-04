import type { Effect } from "effect";
import type { Change } from "./change.ts";
import type { HostError } from "./host-error.ts";
import type { PackagedChange } from "./packaged-change.ts";
import type { Workdir } from "./workdir.ts";
import type { WorkdirFailed } from "./workdir-failed.ts";

interface ChangeUnpacker {
	unpack: (
		packaged: PackagedChange,
		workdir: Workdir,
	) => Effect.Effect<Change, HostError | WorkdirFailed>;
}

export type { ChangeUnpacker };
