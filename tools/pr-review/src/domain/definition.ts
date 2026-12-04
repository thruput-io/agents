class Definition {
	readonly text: string;

	private constructor(text: string) {
		this.text = text;
		Object.freeze(this);
	}

	static of(text: string): Definition {
		return new Definition(text);
	}
}

export { Definition };
