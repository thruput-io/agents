import type { Post } from "./post.ts";
import type { Rule } from "./rule.ts";

class ReviewStatus {
	private readonly heldRemaining: readonly Rule[];
	private readonly heldPosts: readonly Post[];

	private constructor(remaining: readonly Rule[], posts: readonly Post[]) {
		this.heldRemaining = remaining;
		this.heldPosts = posts;
		Object.freeze(this);
	}

	static of(remaining: readonly Rule[], posts: readonly Post[]): ReviewStatus {
		return new ReviewStatus(remaining, posts);
	}

	remaining(): readonly Rule[] {
		return this.heldRemaining;
	}

	posts(): readonly Post[] {
		return this.heldPosts;
	}
}

export { ReviewStatus };
