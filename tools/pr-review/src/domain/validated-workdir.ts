import type { Effect } from "effect";
import type { ProbeId } from "../generated/domain/domain.g.ts";
import type { NotValid, WorkdirFailed } from "./errors.ts";
import type { Posting } from "./posting.ts";
import type { ProbeDir } from "./probe-dir.ts";
import type { TargetUrl } from "./target-url.ts";

interface ValidatedWorkdir {
	probe: (handle: ProbeId) => ProbeDir;
	review: () => Effect.Effect<readonly [TargetUrl, Posting], NotValid>;
	saveTarget: (target: TargetUrl) => Effect.Effect<TargetUrl, WorkdirFailed>;
	markPosted: () => Effect.Effect<Posting, NotValid>;
	markFailed: () => Effect.Effect<Posting, NotValid>;
}

export type { ValidatedWorkdir };
