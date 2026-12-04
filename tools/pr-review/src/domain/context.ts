import { Effect } from "effect";
import { NotValid } from "./not-valid.ts";

const texts = new WeakMap<Context, string>();

class Context {
	private constructor() {
		Object.freeze(this);
	}

	static create(): Context {
		return new Context();
	}
}

const contextCodec = {
	decode: (text: string): Context => {
		const context = Context.create();
		texts.set(context, text);

		return context;
	},
	encode: (context: Context): Effect.Effect<string, NotValid> =>
		Effect.fromNullishOr(texts.get(context)).pipe(
			Effect.mapError((): NotValid => NotValid.create()),
		),
};

export { Context, contextCodec };
