import { basename } from "node:path";
import { Effect } from "effect";
import { DirectoryPath } from "./directory-path.ts";
import { NotValid } from "./errors.ts";
import { TargetUrl } from "./target-url.ts";

const UNDERSCORE_CODE = 95;
const SESSION_SEP = String.fromCharCode(UNDERSCORE_CODE, UNDERSCORE_CODE);

const decodeTargetFromPath = (
	dir: DirectoryPath,
): Effect.Effect<TargetUrl, NotValid> => {
	const name = dir.format((raw) => basename(raw));
	const idx = name.indexOf(SESSION_SEP);
	if (idx < 0) {
		return Effect.fail(NotValid);
	}
	return Effect.try({
		try: () =>
			TargetUrl.of(decodeURIComponent(name.slice(idx + SESSION_SEP.length))),
		catch: (): NotValid => NotValid,
	});
};

class Session {
	private readonly dir: DirectoryPath;
	private readonly target: TargetUrl;

	private constructor(dir: DirectoryPath, target: TargetUrl) {
		this.dir = dir;
		this.target = target;
		Object.freeze(this);
	}

	static of(dir: DirectoryPath, target: TargetUrl): Session {
		return new Session(dir, target);
	}

	static from(raw: string): Effect.Effect<Session, NotValid> {
		return DirectoryPath.from(raw).pipe(
			Effect.flatMap((dir) =>
				decodeTargetFromPath(dir).pipe(
					Effect.map((target) => new Session(dir, target)),
				),
			),
		);
	}

	directory(): DirectoryPath {
		return this.dir;
	}

	targetUrl(): TargetUrl {
		return this.target;
	}
}

export { SESSION_SEP, Session };
