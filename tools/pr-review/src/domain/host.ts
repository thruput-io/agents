import type { Effect } from "effect";
import type { TargetUrl } from "../domain/target-url.ts";
import type { HostError } from "./host-error.ts";
import type { HostFailure } from "./host-failure.ts";
import type { PackagedChange } from "./packaged-change.ts";
import type { Outcome } from "./posting.ts";
import type { UnknownFormat } from "./unknown-format.ts";

type NotReviewable = HostFailure;

interface Host {
	canHandle: (url: TargetUrl) => Effect.Effect<TargetUrl, UnknownFormat>;
	getChange: (url: TargetUrl) => Effect.Effect<PackagedChange, NotReviewable>;
	postReport: (
		url: TargetUrl,
		outcome: Outcome,
	) => Effect.Effect<Outcome, HostError>;
}

export type { Host, NotReviewable };
