import { Effect } from "effect";
import type {
	Assignment,
	Back,
	Entry,
	Forward,
	NoPage,
	NoReview,
	NotAcknowledged,
	PageView,
	Probe,
	Review,
	ReviewStore,
} from "../../domain/index.ts";

type Turned = Effect.Effect<PageView, NoReview | NoPage | NotAcknowledged>;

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
				(assignment: Assignment): Effect.Effect<Assignment, NotAcknowledged> =>
					assignment.acknowledged(),
			),
			Effect.flatMap(
				(): Effect.Effect<Review, NoReview> => this.store.append(probe, turn),
			),
			Effect.flatMap(
				(
					review: Review,
				): Effect.Effect<PageView, NoReview | NoPage | NotAcknowledged> =>
					review.pageOf(probe),
			),
		);
	}
}

export { PagingController };
