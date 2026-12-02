import type { Term as TermShape } from "../generated/domain/term.g.ts";

class Term {
	private readonly slug: TermShape["slug"];

	private constructor(shape: TermShape) {
		this.slug = shape.slug;
		Object.freeze(this);
	}

	static of(shape: TermShape): Term {
		return new Term(shape);
	}

	static shapeOf(term: Term): TermShape {
		return { slug: term.slug };
	}

	selectFrom<Item>(pairs: readonly (readonly [Term, Item])[]): readonly Item[] {
		return pairs
			.filter(([defined]) => defined.slug === this.slug)
			.map(([, item]) => item);
	}
}

export { Term };
