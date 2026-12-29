import { isAbsolute, join } from "node:path";
import { Effect } from "effect";
import { NotValid } from "./errors.ts";

class DirectoryPath {
	private readonly raw: string;

	private constructor(raw: string) {
		this.raw = raw;
		Object.freeze(this);
	}

	static from(raw: string): Effect.Effect<DirectoryPath, NotValid> {
		if (!isAbsolute(raw)) {
			return Effect.fail(NotValid);
		}
		return Effect.succeed(new DirectoryPath(raw));
	}

	child(...segments: readonly string[]): DirectoryPath {
		return new DirectoryPath(join(this.raw, ...segments));
	}

	format<Result>(render: (raw: string) => Result): Result {
		return render(this.raw);
	}
}

export { DirectoryPath };
