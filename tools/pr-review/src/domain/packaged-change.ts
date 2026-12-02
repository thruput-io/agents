import type { Effect } from "effect";
import type { Change } from "./change.ts";
import type { Workdir } from "./workdir.ts";

interface PackagedChange {
	unpackTo: (workdir: Workdir) => Effect.Effect<Change>;
}

export type { PackagedChange };
