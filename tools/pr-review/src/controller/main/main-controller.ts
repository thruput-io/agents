import { Effect } from "effect";
import type { Agent } from "../../domain/agent.ts";
import type { Change } from "../../domain/change.ts";
import type { HandledUrl, Host, NotReviewable } from "../../domain/host.ts";
import type { NoReview } from "../../domain/no-review.ts";
import type { NotStarted } from "../../domain/not-started.ts";
import type { PackagedChange } from "../../domain/packaged-change.ts";
import type { Review } from "../../domain/review.ts";
import type { ReviewStatus } from "../../domain/review-status.ts";
import type { ReviewStore } from "../../domain/review-store.ts";
import type { Rules } from "../../domain/rules.ts";
import type { Session } from "../../domain/session.ts";
import type { TargetUrl } from "../../domain/target-url.ts";
import type { Workdir } from "../../domain/workdir.ts";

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
	): Effect.Effect<Session, NotReviewable | NotStarted> {
		return this.host.canHandle(url).pipe(
			Effect.flatMap(
				(handled: HandledUrl): Effect.Effect<PackagedChange, NotReviewable> =>
					handled.getChange(),
			),
			Effect.flatMap(
				(packaged: PackagedChange): Effect.Effect<Change> =>
					packaged.unpackTo(workdir),
			),
			Effect.flatMap(
				(change: Change): Effect.Effect<Session, NotStarted> =>
					this.started(change, rules),
			),
		);
	}

	private started(
		change: Change,
		rules: Rules,
	): Effect.Effect<Session, NotStarted> {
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
