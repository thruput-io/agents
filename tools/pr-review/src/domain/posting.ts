import { Effect } from "effect";

interface PostingCases<Result> {
	readonly pending: () => Result;
	readonly posted: () => Result;
	readonly failed: () => Result;
}

class Posting {
	private readonly runIfNotPosted: <E>(
		action: () => Effect.Effect<void, E>,
	) => Effect.Effect<void, E>;
	private readonly dispatch: <Result>(cases: PostingCases<Result>) => Result;

	static readonly pending: Posting = new Posting(
		(action) => action(),
		(cases) => cases.pending(),
	);
	static readonly posted: Posting = new Posting(
		() => Effect.void,
		(cases) => cases.posted(),
	);
	static readonly failed: Posting = new Posting(
		(action) => action(),
		(cases) => cases.failed(),
	);

	private constructor(
		runIfNotPosted: <E>(
			action: () => Effect.Effect<void, E>,
		) => Effect.Effect<void, E>,
		dispatch: <Result>(cases: PostingCases<Result>) => Result,
	) {
		this.runIfNotPosted = runIfNotPosted;
		this.dispatch = dispatch;
		Object.freeze(this);
	}

	whenNotPosted<E>(
		action: () => Effect.Effect<void, E>,
	): Effect.Effect<void, E> {
		return this.runIfNotPosted(action);
	}

	match<Result>(cases: PostingCases<Result>): Result {
		return this.dispatch(cases);
	}
}

export { Posting };
