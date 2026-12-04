class Page {
	readonly text: string;

	private constructor(text: string) {
		this.text = text;
		Object.freeze(this);
	}

	static of(text: string): Page {
		return new Page(text);
	}
}

export { Page };
