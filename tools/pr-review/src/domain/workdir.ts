import type { Effect } from "effect";
import type { NotValid, WorkdirFailed } from "./errors.ts";
import type { ValidatedWorkdir } from "./validated-workdir.ts";

interface Workdir {
	ensure: () => Effect.Effect<ValidatedWorkdir, WorkdirFailed>;
	open: () => Effect.Effect<ValidatedWorkdir, NotValid>;
}

export type { Workdir };
