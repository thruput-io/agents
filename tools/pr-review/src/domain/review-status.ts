import type { Ledger } from "./ledger.ts";
import type { Post } from "./post.ts";
import type { Rule } from "./rule.ts";

class ReviewStatus {
	private readonly heldLedgers: readonly Ledger[];
	private readonly heldPosts: readonly Post[];

	private constructor(ledgers: readonly Ledger[], posts: readonly Post[]) {
		this.heldLedgers = ledgers;
		this.heldPosts = posts;
		Object.freeze(this);
	}

	static of(ledgers: readonly Ledger[], posts: readonly Post[]): ReviewStatus {
		return new ReviewStatus(ledgers, posts);
	}

	remaining(): readonly Rule[] {
		return this.heldLedgers.flatMap((ledger: Ledger): readonly Rule[] =>
			ledger.remaining(),
		);
	}

	posts(): readonly Post[] {
		return this.heldPosts;
	}
}

export { ReviewStatus };
