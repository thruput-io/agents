class Probe {
	private readonly key: symbol;
	readonly handle: string;

	private constructor(handle: string) {
		this.key = Symbol.for(handle);
		this.handle = handle;
		Object.freeze(this);
	}

	static of(handle: string): Probe {
		return new Probe(handle);
	}

	selectFrom<Held>(entries: readonly (readonly [Probe, Held])[]): Held[] {
		return entries
			.filter(([probe]: readonly [Probe, Held]) => probe.key === this.key)
			.map(([, held]: readonly [Probe, Held]): Held => held);
	}
}

export { Probe };
