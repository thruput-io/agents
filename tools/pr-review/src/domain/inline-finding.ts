class InlineFinding {
	private readonly path: string;
	private readonly lineNumber: number;
	private readonly message: string;

	private constructor(path: string, lineNumber: number, message: string) {
		this.path = path;
		this.lineNumber = lineNumber;
		this.message = message;
		Object.freeze(this);
	}

	static of(path: string, lineNumber: number, message: string): InlineFinding {
		return new InlineFinding(path, lineNumber, message);
	}

	fold<Result>(
		into: (file: string, line: number, body: string) => Result,
	): Result {
		return into(this.path, this.lineNumber, this.message);
	}
}

export { InlineFinding };
