import { Effect } from "effect";

type PostingValue = "pending" | "posted" | "failed";

interface PostingCases<Result> {
	readonly pending: () => Result;
	readonly posted: () => Result;
	readonly failed: () => Result;
}

class Posting {
	private readonly kind: PostingValue;

	private constructor(kind: PostingValue) {
		this.kind = kind;
		Object.freeze(this);
	}

	static from(kind: PostingValue): Posting {
		return new Posting(kind);
	}

	value(): PostingValue {
		return this.kind;
	}

	whenNotPosted<E>(
		action: () => Effect.Effect<void, E>,
	): Effect.Effect<void, E> {
		if (this.kind === "posted") {
			return Effect.void;
		}
		return action();
	}

	match<Result>(cases: PostingCases<Result>): Result {
		if (this.kind === "posted") {
			return cases.posted();
		}
		if (this.kind === "failed") {
			return cases.failed();
		}
		return cases.pending();
	}
}

export { Posting };
