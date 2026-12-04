import { Effect } from "effect";
import { NotValid } from "./not-valid.ts";

const paths = new WeakMap<Workdir, string>();

class Workdir {
	private constructor() {
		Object.freeze(this);
	}

	static create(): Workdir {
		return new Workdir();
	}
}

const workdirCodec = {
	decode: (path: string): Workdir => {
		const workdir = Workdir.create();
		paths.set(workdir, path);

		return workdir;
	},
	encode: (workdir: Workdir): Effect.Effect<string, NotValid> =>
		Effect.fromNullishOr(paths.get(workdir)).pipe(
			Effect.mapError((): NotValid => NotValid.create()),
		),
};

export { Workdir, workdirCodec };
