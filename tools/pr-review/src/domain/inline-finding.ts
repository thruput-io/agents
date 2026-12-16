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

	file(): string {
		return this.path;
	}

	line(): number {
		return this.lineNumber;
	}

	body(): string {
		return this.message;
	}
}

export { InlineFinding };
