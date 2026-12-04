class Term {
	private readonly key: symbol;

	private constructor(key: symbol) {
		this.key = key;
		Object.freeze(this);
	}

	static of(key: symbol): Term {
		return new Term(key);
	}

	selectFrom<Held>(entries: readonly (readonly [Term, Held])[]): Held[] {
		return entries
			.filter(([term]: readonly [Term, Held]) => term.key === this.key)
			.map(([, held]: readonly [Term, Held]): Held => held);
	}
}

export { Term };
