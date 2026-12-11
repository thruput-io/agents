import type { Effect } from "effect";
import type { Verdict } from "../generated/domain/domain.g.ts";
import type {
	AlreadyReviewed,
	HostError,
	Refused,
	TooLarge,
	UnknownFormat,
} from "./errors.ts";
import type { PackagedChange } from "./packaged-change.ts";
import type { TargetUrl } from "./target-url.ts";

type NotReviewable =
	| UnknownFormat
	| AlreadyReviewed
	| TooLarge
	| Refused
	| HostError;

interface Host {
	canHandle: (url: TargetUrl) => Effect.Effect<TargetUrl, UnknownFormat>;
	getChange: (url: TargetUrl) => Effect.Effect<PackagedChange, NotReviewable>;
	postReport: (
		url: TargetUrl,
		verdicts: readonly Verdict[],
	) => Effect.Effect<readonly Verdict[], HostError>;
}

export type { Host, NotReviewable };
