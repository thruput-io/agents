import { Effect } from "effect";
import type {
	Assignment,
	History,
	HistoryStore,
	NoReview,
	Probe,
	Recorded,
	Review,
	ReviewStore,
	Rules,
	Session,
} from "../../domain/index.ts";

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
	append: (probe: Probe, recorded: Recorded): Effect.Effect<Review, NoReview> =>
		assigned(histories, rules, probe).pipe(
			Effect.flatMap(
				(): Effect.Effect<History, NoReview> =>
					histories.append(probe, recorded),
			),
			Effect.map(besideProbe(rules, probe)),
		),
});

export { reviewStoreOver };
