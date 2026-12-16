class LedgerDocument {
	private readonly name: string;
	private readonly body: string;

	private constructor(name: string, body: string) {
		this.name = name;
		this.body = body;
		Object.freeze(this);
	}

	static of(name: string, body: string): LedgerDocument {
		return new LedgerDocument(name, body);
	}

	fold<Result>(into: (fileName: string, content: string) => Result): Result {
		return into(this.name, this.body);
	}
}

export { LedgerDocument };
