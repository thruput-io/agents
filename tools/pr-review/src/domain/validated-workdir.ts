import type { Effect } from "effect";
import type { PostingState, ProbeId } from "../generated/domain/domain.g.ts";
import type { WorkdirFailed } from "./errors.ts";
import type { ProbeDir } from "./probe-dir.ts";
import type { TargetUrl } from "./target-url.ts";

interface ValidatedWorkdir {
	probe: (handle: ProbeId) => ProbeDir;
	review: () => Effect.Effect<
		readonly [TargetUrl, PostingState],
		WorkdirFailed
	>;
	saveReview: (
		target: TargetUrl,
		posting: PostingState,
	) => Effect.Effect<PostingState, WorkdirFailed>;
}

export type { ValidatedWorkdir };
