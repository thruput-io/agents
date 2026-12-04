import { Effect } from "effect";
import { NotValid } from "./not-valid.ts";

const handles = new WeakMap<Probe, string>();

class Probe {
	private readonly key: symbol;

	private constructor(key: symbol) {
		this.key = key;
		Object.freeze(this);
	}

	static of(key: symbol): Probe {
		return new Probe(key);
	}

	selectFrom<Held>(entries: readonly (readonly [Probe, Held])[]): Held[] {
		return entries
			.filter(([probe]: readonly [Probe, Held]) => probe.key === this.key)
			.map(([, held]: readonly [Probe, Held]): Held => held);
	}
}

const probeCodec = {
	decode: (handle: string): Probe => {
		const probe = Probe.of(Symbol.for(handle));
		handles.set(probe, handle);

		return probe;
	},
	encode: (probe: Probe): Effect.Effect<string, NotValid> =>
		Effect.fromNullishOr(handles.get(probe)).pipe(
			Effect.mapError((): NotValid => NotValid.create()),
		),
};

export { Probe, probeCodec };
