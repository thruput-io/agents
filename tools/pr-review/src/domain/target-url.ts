import { Effect } from "effect";
import { NotValid } from "./not-valid.ts";

const addresses = new WeakMap<TargetUrl, string>();

class TargetUrl {
	private constructor() {
		Object.freeze(this);
	}

	static create(): TargetUrl {
		return new TargetUrl();
	}
}

const targetUrlCodec = {
	decode: (address: string): TargetUrl => {
		const url = TargetUrl.create();
		addresses.set(url, address);

		return url;
	},
	encode: (url: TargetUrl): Effect.Effect<string, NotValid> =>
		Effect.fromNullishOr(addresses.get(url)).pipe(
			Effect.mapError((): NotValid => NotValid.create()),
		),
};

export { TargetUrl, targetUrlCodec };
