import { Effect } from "effect";
import type { Assignment } from "../../domain/assignment.ts";
import type { History } from "../../domain/history.ts";
import type { HistoryStore } from "../../domain/history-store.ts";
import type { NoReview } from "../../domain/no-review.ts";
import type { Probe } from "../../domain/probe.ts";
import type { Recorded, Review } from "../../domain/review.ts";
import type { NotRecorded, ReviewStore } from "../../domain/review-store.ts";
import type { Rules } from "../../domain/rules.ts";
import type { Session } from "../../domain/session.ts";

const besideProbe =
	(rules: Rules, probe: Probe) =>
	(history: History): Review =>
		history.reviewOf(rules.probesBeside(probe));

const assigned = (
	histories: HistoryStore,
	rules: Rules,
	probe: Probe,
): Effect.Effect<Assignment, NoReview> =>
	histories.ofProbe(probe).pipe(
		Effect.map(besideProbe(rules, probe)),
		Effect.flatMap(
			(review: Review): Effect.Effect<Assignment, NoReview> =>
				review.assignmentOf(probe),
		),
	);

const reviewStoreOver = (
	histories: HistoryStore,
	rules: Rules,
): ReviewStore => ({
	created: histories.created,
	save: histories.save,
	inWorkdir: (session: Session): Effect.Effect<Review, NoReview> =>
		histories
			.inWorkdir(session)
			.pipe(
				Effect.map(
					(history: History): Review =>
						history.reviewOf(rules.probesIn(session)),
				),
			),
	ofProbe: (probe: Probe): Effect.Effect<Assignment, NoReview> =>
		assigned(histories, rules, probe),
	append: (
		probe: Probe,
		recorded: Recorded,
	): Effect.Effect<Review, NotRecorded> =>
		assigned(histories, rules, probe).pipe(
			Effect.flatMap(
				(): Effect.Effect<History, NotRecorded> =>
					histories.append(probe, recorded),
			),
			Effect.map(besideProbe(rules, probe)),
		),
});

export { reviewStoreOver };
