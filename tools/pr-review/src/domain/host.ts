import type { Effect } from "effect";
import type { HostError, Refused, TooLarge, UnknownFormat } from "./errors.ts";
import type { PackagedChange } from "./packaged-change.ts";
import type { Review } from "./review.ts";
import type { Session } from "./session.ts";
import type { TargetUrl } from "./target-url.ts";
import type { ThreadOperationPort } from "./thread-operation.ts";

type NotReviewable = UnknownFormat | TooLarge | Refused | HostError;

interface Host extends ThreadOperationPort {
	getChange: (url: TargetUrl) => Effect.Effect<PackagedChange, NotReviewable>;
	postReport: (
		session: Session,
		review: Review,
	) => Effect.Effect<Review, HostError>;
}

export type { Host, NotReviewable };
