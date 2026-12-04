class Anchor {
	readonly location: string;

	private constructor(location: string) {
		this.location = location;
		Object.freeze(this);
	}

	static of(location: string): Anchor {
		return new Anchor(location);
	}
}

export { Anchor };
