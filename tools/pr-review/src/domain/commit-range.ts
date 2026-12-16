import type { CommitSha } from "./commit-sha.ts";

class CommitRange {
	private readonly baseCommit: CommitSha;
	private readonly headCommit: CommitSha;

	private constructor(baseCommit: CommitSha, headCommit: CommitSha) {
		this.baseCommit = baseCommit;
		this.headCommit = headCommit;
		Object.freeze(this);
	}

	static of(baseCommit: CommitSha, headCommit: CommitSha): CommitRange {
		return new CommitRange(baseCommit, headCommit);
	}

	fold<Result>(into: (base: CommitSha, head: CommitSha) => Result): Result {
		return into(this.baseCommit, this.headCommit);
	}
}

export { CommitRange };
