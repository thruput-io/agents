class Workflow {
	readonly steps: readonly string[];

	private constructor(steps: readonly string[]) {
		this.steps = [...steps];
		Object.freeze(this);
	}

	static of(steps: readonly string[]): Workflow {
		return new Workflow(steps);
	}
}

export { Workflow };
