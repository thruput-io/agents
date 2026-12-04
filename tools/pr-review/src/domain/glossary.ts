import { Effect } from "effect";
import type { Definition } from "./definition.ts";
import { NotDefined } from "./not-defined.ts";
import type { Term } from "./term.ts";

type Defined = readonly [Term, Definition];

class Glossary {
	private readonly entries: readonly Defined[];

	private constructor(entries: readonly Defined[]) {
		this.entries = [...entries];
		Object.freeze(this);
	}

	static of(entries: readonly Defined[]): Glossary {
		return new Glossary(entries);
	}

	definitionOf(term: Term): Effect.Effect<Definition, NotDefined> {
		return Effect.fromNullishOr(term.selectFrom(this.entries)[0]).pipe(
			Effect.mapError((): NotDefined => NotDefined.create()),
		);
	}
}

export type { Defined };
export { Glossary };
