class Description {
	readonly text: string;

	private constructor(text: string) {
		this.text = text;
		Object.freeze(this);
	}

	static of(text: string): Description {
		return new Description(text);
	}
}

export { Description };
