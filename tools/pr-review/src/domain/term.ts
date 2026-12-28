import slugify from "@sindresorhus/slugify";
import { Effect } from "effect";
import type { Definitions } from "../generated/domain/definitions.g.ts";
import type {
	Axioms,
	Principles,
	Rationales,
	Rule,
	Standards,
	Taxonomy,
	Values,
} from "../generated/domain/domain.g.ts";
import { NotDefined, NotValid } from "./errors.ts";

type ArrayElement<T> = T extends readonly (infer Item)[] ? Item : never;
type EntriesOf<T> = ArrayElement<T[keyof T]>;

type GovernanceEntry =
	| Rule
	| EntriesOf<Principles>
	| EntriesOf<Rationales>
	| EntriesOf<Axioms>
	| EntriesOf<Values>
	| EntriesOf<Standards>
	| EntriesOf<Definitions>
	| EntriesOf<Taxonomy>;

class Term {
	private readonly slug: string;

	private constructor(slug: string) {
		this.slug = slug;
		Object.freeze(this);
	}

	static from(raw: string): Effect.Effect<Term, NotValid> {
		const slug = slugify(raw);
		if (slug.length === 0) {
			return Effect.fail(NotValid);
		}
		return Effect.succeed(new Term(slug));
	}

	definitionIn(
		corpus: readonly GovernanceEntry[],
	): Effect.Effect<GovernanceEntry, NotDefined> {
		const found = corpus.find((entry) => slugify(entry.id) === this.slug);
		if (found === undefined) {
			return Effect.fail(NotDefined);
		}
		return Effect.succeed(found);
	}
}

export type { GovernanceEntry };
export { Term };
