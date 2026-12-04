import { Effect } from "effect";
import { NotValid } from "./not-valid.ts";

const texts = new WeakMap<Description, string>();

class Description {
	private constructor() {
		Object.freeze(this);
	}

	static create(): Description {
		return new Description();
	}
}

const descriptionCodec = {
	decode: (text: string): Description => {
		const description = Description.create();
		texts.set(description, text);

		return description;
	},
	encode: (description: Description): Effect.Effect<string, NotValid> =>
		Effect.fromNullishOr(texts.get(description)).pipe(
			Effect.mapError((): NotValid => NotValid.create()),
		),
};

export { Description, descriptionCodec };
