import { Effect } from "effect";

type PostingValue = "pending" | "posted" | "failed";

interface PostingCases<Result> {
	readonly pending: () => Result;
	readonly posted: () => Result;
	readonly failed: () => Result;
}

class Posting {
	private readonly kind: PostingValue;
	private readonly runIfNotPosted: <E>(
		action: () => Effect.Effect<void, E>,
	) => Effect.Effect<void, E>;
	private readonly dispatch: <Result>(cases: PostingCases<Result>) => Result;

	private static readonly POSTINGS: Readonly<Record<PostingValue, Posting>> = {
		pending: new Posting(
			"pending",
			(action) => action(),
			(cases) => cases.pending(),
		),
		posted: new Posting(
			"posted",
			() => Effect.void,
			(cases) => cases.posted(),
		),
		failed: new Posting(
			"failed",
			(action) => action(),
			(cases) => cases.failed(),
		),
	};

	private constructor(
		kind: PostingValue,
		runIfNotPosted: <E>(
			action: () => Effect.Effect<void, E>,
		) => Effect.Effect<void, E>,
		dispatch: <Result>(cases: PostingCases<Result>) => Result,
	) {
		this.kind = kind;
		this.runIfNotPosted = runIfNotPosted;
		this.dispatch = dispatch;
		Object.freeze(this);
	}

	static from(kind: PostingValue): Posting {
		return Posting.POSTINGS[kind];
	}

	value(): PostingValue {
		return this.kind;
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

export { Posting, type PostingValue };
