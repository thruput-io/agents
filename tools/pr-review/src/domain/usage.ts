class Usage {
	readonly lines: readonly string[];

	private constructor(lines: readonly string[]) {
		this.lines = [...lines];
		Object.freeze(this);
	}

	static of(lines: readonly string[]): Usage {
		return new Usage(lines);
	}
}

export { Usage };
