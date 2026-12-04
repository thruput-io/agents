import { Effect } from "effect";
import { NotValid } from "./not-valid.ts";

const locations = new WeakMap<Anchor, string>();

class Anchor {
	private constructor() {
		Object.freeze(this);
	}

	static create(): Anchor {
		return new Anchor();
	}
}

const anchorCodec = {
	decode: (location: string): Anchor => {
		const anchor = Anchor.create();
		locations.set(anchor, location);

		return anchor;
	},
	encode: (anchor: Anchor): Effect.Effect<string, NotValid> =>
		Effect.fromNullishOr(locations.get(anchor)).pipe(
			Effect.mapError((): NotValid => NotValid.create()),
		),
};

export { Anchor, anchorCodec };
