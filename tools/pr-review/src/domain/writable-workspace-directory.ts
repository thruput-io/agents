import { randomUUID } from "node:crypto";
import { accessSync, constants } from "node:fs";
import { Effect } from "effect";
import { DirectoryPath } from "./directory-path.ts";
import { WorkdirFailed } from "./errors.ts";
import { SESSION_SEP, Session } from "./session.ts";
import type { TargetUrl } from "./target-url.ts";

class WritableWorkspaceDirectory {
	private readonly dir: DirectoryPath;

	private constructor(dir: DirectoryPath) {
		this.dir = dir;
		Object.freeze(this);
	}

	static from(
		raw: string,
	): Effect.Effect<WritableWorkspaceDirectory, WorkdirFailed> {
		return DirectoryPath.from(raw).pipe(
			Effect.mapError((): WorkdirFailed => WorkdirFailed),
			Effect.tap((dir) =>
				Effect.try({
					try: () => dir.format((p) => accessSync(p, constants.W_OK)),
					catch: (): WorkdirFailed => WorkdirFailed,
				}),
			),
			Effect.map((dir) => new WritableWorkspaceDirectory(dir)),
		);
	}

	sessionDir(target: TargetUrl): Session {
		const slug = encodeURIComponent(target.address());
		const dir = this.dir.child(
			[randomUUID(), SESSION_SEP, slug].join(String.fromCharCode()),
		);
		return Session.of(dir, target);
	}

	directory(): DirectoryPath {
		return this.dir;
	}
}

export { WritableWorkspaceDirectory };
