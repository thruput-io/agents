import { Effect } from "effect";
import { NotValid } from "./not-valid.ts";

const texts = new WeakMap<Definition, string>();

class Definition {
	private constructor() {
		Object.freeze(this);
	}

	static create(): Definition {
		return new Definition();
	}
}

const definitionCodec = {
	decode: (text: string): Definition => {
		const definition = Definition.create();
		texts.set(definition, text);

		return definition;
	},
	encode: (definition: Definition): Effect.Effect<string, NotValid> =>
		Effect.fromNullishOr(texts.get(definition)).pipe(
			Effect.mapError((): NotValid => NotValid.create()),
		),
};

export { Definition, definitionCodec };
