class Context {
	readonly text: string;

	private constructor(text: string) {
		this.text = text;
		Object.freeze(this);
	}

	static of(text: string): Context {
		return new Context(text);
	}
}

export { Context };
