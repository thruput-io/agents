import { Effect } from "effect";
import type {
	Agent,
	Change,
	ChangeUnpacker,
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

interface MainPorts {
	readonly host: Host;
	readonly unpacker: ChangeUnpacker;
	readonly store: ReviewStore;
	readonly agent: Agent;
}

class MainController {
	private readonly host: Host;
	private readonly unpacker: ChangeUnpacker;
	private readonly store: ReviewStore;
	private readonly agent: Agent;

	private constructor({ host, unpacker, store, agent }: MainPorts) {
		this.host = host;
		this.unpacker = unpacker;
		this.store = store;
		this.agent = agent;
	}

	static over(ports: MainPorts): MainController {
		return new MainController(ports);
	}

	prepare(
		url: TargetUrl,
		workdir: Workdir,
		rules: Rules,
	): Effect.Effect<Session, NotReviewable | NotStarted | WorkdirFailed> {
		return this.host.canHandle(url).pipe(
			Effect.flatMap(
				(handled: TargetUrl): Effect.Effect<PackagedChange, NotReviewable> =>
					this.host.getChange(handled),
			),
			Effect.flatMap(
				(
					packaged: PackagedChange,
				): Effect.Effect<Change, HostError | WorkdirFailed> =>
					this.unpacker.unpack(packaged, workdir),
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
