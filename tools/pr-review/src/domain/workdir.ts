import type { Effect } from "effect";
import type { WorkdirFailed } from "./errors.ts";
import type { ValidatedWorkdir } from "./validated-workdir.ts";

interface Workdir {
	ensure: () => Effect.Effect<ValidatedWorkdir, WorkdirFailed>;
}

export type { Workdir };
