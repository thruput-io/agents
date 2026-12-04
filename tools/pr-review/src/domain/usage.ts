import { Effect } from "effect";
import { NotValid } from "./not-valid.ts";

const lineLists = new WeakMap<Usage, readonly string[]>();

class Usage {
	private constructor() {
		Object.freeze(this);
	}

	static create(): Usage {
		return new Usage();
	}
}

const usageCodec = {
	decode: (lines: readonly string[]): Usage => {
		const usage = Usage.create();
		lineLists.set(usage, [...lines]);

		return usage;
	},
	encode: (usage: Usage): Effect.Effect<string[], NotValid> =>
		Effect.fromNullishOr(lineLists.get(usage)).pipe(
			Effect.map((lines: readonly string[]): string[] => [...lines]),
			Effect.mapError((): NotValid => NotValid.create()),
		),
};

export { Usage, usageCodec };
