import type { PostingState } from "../generated/domain/domain.g.ts";

interface PostingCases<Result> {
	pending: () => Result;
	posted: () => Result;
	failed: () => Result;
}

class Posting {
	private readonly state: PostingState;

	private constructor(state: PostingState) {
		this.state = state;
		Object.freeze(this);
	}

	static of(state: PostingState): Posting {
		return new Posting(state);
	}

	static from(state: PostingState): Posting {
		if (state === "posted") {
			return PostingPosted;
		}
		if (state === "failed") {
			return PostingFailed;
		}
		return PostingPending;
	}

	match<Result>(cases: PostingCases<Result>): Result {
		return cases[this.state]();
	}
}

const PostingPending: Posting = Posting.of("pending");
const PostingPosted: Posting = Posting.of("posted");
const PostingFailed: Posting = Posting.of("failed");

export { Posting, PostingFailed, PostingPending, PostingPosted };
