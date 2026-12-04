import type { Effect } from "effect";
import type { History } from "./history.ts";
import type { NoReview } from "./no-review.ts";
import type { Probe } from "./probe.ts";
import type { Recorded, Review } from "./review.ts";
import type { Session } from "./session.ts";
import type { WorkdirFailed } from "./workdir-failed.ts";

interface HistoryStore {
	save: (
		session: Session,
		review: Review,
	) => Effect.Effect<Review, WorkdirFailed>;
	inWorkdir: (session: Session) => Effect.Effect<History, NoReview>;
	ofProbe: (probe: Probe) => Effect.Effect<History, NoReview>;
	append: (
		probe: Probe,
		recorded: Recorded,
	) => Effect.Effect<History, NoReview>;
}

export type { HistoryStore };
