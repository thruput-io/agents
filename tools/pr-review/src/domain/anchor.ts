class Anchor {
	private readonly value: string;

	private constructor(location: string) {
		this.value = location;
		Object.freeze(this);
	}

	static of(location: string): Anchor {
		return new Anchor(location);
	}

	location(): string {
		return this.value;
	}
}

export { Anchor };
