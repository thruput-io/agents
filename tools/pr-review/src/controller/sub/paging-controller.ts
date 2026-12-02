import { Effect } from "effect";
import type { Assignment, Entry } from "../../domain/assignment.ts";
import type { Back } from "../../domain/back.ts";
import type { Forward } from "../../domain/forward.ts";
import type { NoPage } from "../../domain/no-page.ts";
import type { NoReview } from "../../domain/no-review.ts";
import type { NotAcknowledged } from "../../domain/not-acknowledged.ts";
import type { Page } from "../../domain/page.ts";
import type { Probe } from "../../domain/probe.ts";
import type { Review } from "../../domain/review.ts";
import type { ReviewStore } from "../../domain/review-store.ts";
import type { Rule } from "../../domain/rule.ts";

type Turned = Effect.Effect<Page, NoReview | NoPage | NotAcknowledged>;

class PagingController {
	private readonly store: ReviewStore;

	private constructor(store: ReviewStore) {
		this.store = store;
	}

	static over(store: ReviewStore): PagingController {
		return new PagingController(store);
	}

	next(probe: Probe, turn: Forward): Turned {
		return this.turned(probe, turn);
	}

	prev(probe: Probe, turn: Back): Turned {
		return this.turned(probe, turn);
	}

	private turned(probe: Probe, turn: Entry): Turned {
		return this.store.ofProbe(probe).pipe(
			Effect.flatMap(
				(
					assignment: Assignment,
				): Effect.Effect<readonly Rule[], NotAcknowledged> =>
					assignment.briefing().rules(),
			),
			Effect.flatMap(
				(): Effect.Effect<Review, NoReview> => this.store.append(probe, turn),
			),
			Effect.flatMap(
				(review: Review): Effect.Effect<Assignment, NoReview> =>
					review.assignmentOf(probe),
			),
			Effect.flatMap(
				(
					assignment: Assignment,
				): Effect.Effect<Page, NoPage | NotAcknowledged> =>
					assignment.briefing().page(),
			),
		);
	}
}

export { PagingController };
