import type { Effect } from "effect";
import type { ProbeId } from "../generated/domain/domain.g.ts";
import type { WorkdirFailed } from "./errors.ts";
import type { ProbeDir } from "./probe-dir.ts";
import type { TargetUrl } from "./target-url.ts";

interface ValidatedWorkdir {
	probe: (handle: ProbeId) => ProbeDir;
	target: () => Effect.Effect<TargetUrl, WorkdirFailed>;
	saveTarget: (target: TargetUrl) => Effect.Effect<TargetUrl, WorkdirFailed>;
}

export type { ValidatedWorkdir };
