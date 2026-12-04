import { Effect } from "effect";
import { NotValid } from "./not-valid.ts";

const directories = new WeakMap<CreatedDir, string>();

class CreatedDir {
	private constructor() {
		Object.freeze(this);
	}

	static create(): CreatedDir {
		return new CreatedDir();
	}
}

const createdDirCodec = {
	decode: (path: string): CreatedDir => {
		const dir = CreatedDir.create();
		directories.set(dir, path);

		return dir;
	},
	encode: (dir: CreatedDir): Effect.Effect<string, NotValid> =>
		Effect.fromNullishOr(directories.get(dir)).pipe(
			Effect.mapError((): NotValid => NotValid.create()),
		),
};

export { CreatedDir, createdDirCodec };
