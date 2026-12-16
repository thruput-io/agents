class CommitSha {
	private readonly value: string;

	private constructor(value: string) {
		this.value = value;
		Object.freeze(this);
	}

	static of(value: string): CommitSha {
		return new CommitSha(value);
	}

	fold<Result>(into: (sha: string) => Result): Result {
		return into(this.value);
	}
}

export { CommitSha };
