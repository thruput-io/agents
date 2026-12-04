import { Effect } from "effect";
import type {
	Agent,
	Change,
	HandledUrl,
	Host,
	HostError,
	NoReview,
	NotReviewable,
	NotStarted,
	PackagedChange,
	Review,
	ReviewStatus,
	ReviewStore,
	Rules,
	Session,
	TargetUrl,
	Workdir,
	WorkdirFailed,
} from "../../domain/index.ts";

class MainController {
	private readonly host: Host;
	private readonly store: ReviewStore;
	private readonly agent: Agent;

	private constructor(host: Host, store: ReviewStore, agent: Agent) {
		this.host = host;
		this.store = store;
		this.agent = agent;
	}

	static over(host: Host, store: ReviewStore, agent: Agent): MainController {
		return new MainController(host, store, agent);
	}

	prepare(
		url: TargetUrl,
		workdir: Workdir,
		rules: Rules,
	): Effect.Effect<Session, NotReviewable | NotStarted | WorkdirFailed> {
		return this.host.canHandle(url).pipe(
			Effect.flatMap(
				(handled: HandledUrl): Effect.Effect<PackagedChange, NotReviewable> =>
					handled.getChange(),
			),
			Effect.flatMap(
				(
					packaged: PackagedChange,
				): Effect.Effect<Change, HostError | WorkdirFailed> =>
					packaged.unpackTo(workdir),
			),
			Effect.flatMap(
				(change: Change): Effect.Effect<Session, NotStarted | WorkdirFailed> =>
					this.started(change, rules),
			),
		);
	}

	private started(
		change: Change,
		rules: Rules,
	): Effect.Effect<Session, NotStarted | WorkdirFailed> {
		return this.store.save(change.inSession(), change.review(rules)).pipe(
			Effect.flatMap(
				(review: Review): Effect.Effect<Review, NotStarted> =>
					review.spawnedBy(this.agent),
			),
			Effect.map((): Session => change.inSession()),
		);
	}

	status(workdir: Session): Effect.Effect<ReviewStatus, NoReview> {
		return this.store
			.inWorkdir(workdir)
			.pipe(Effect.map((review: Review): ReviewStatus => review.status()));
	}
}

export { MainController };
