import type { Effect } from "effect";
import type {
	PostingState,
	ProbeId,
	Verdict,
} from "../generated/domain/domain.g.ts";
import type { HostError, WorkdirFailed } from "./errors.ts";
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
	recordPosting: (
		post: (target: TargetUrl) => Effect.Effect<readonly Verdict[], HostError>,
	) => Effect.Effect<PostingState, WorkdirFailed>;
}

export type { ValidatedWorkdir };
