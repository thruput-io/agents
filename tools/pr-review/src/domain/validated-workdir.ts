import type { Effect } from "effect";
import type { ProbeId, ReviewRecord } from "../generated/domain/domain.g.ts";
import type { WorkdirFailed } from "./errors.ts";
import type { ProbeDir } from "./probe-dir.ts";

interface ValidatedWorkdir {
	probe: (handle: ProbeId) => ProbeDir;
	review: () => Effect.Effect<ReviewRecord, WorkdirFailed>;
	saveReview: (
		record: ReviewRecord,
	) => Effect.Effect<ReviewRecord, WorkdirFailed>;
}

export type { ValidatedWorkdir };
