import { readFileSync } from "node:fs";
import process from "node:process";
import { Effect } from "effect";
import treeKill from "tree-kill";
import type { DirectoryPath } from "../domain/directory-path.ts";

class ProcessId {
	private readonly value: number;

	private constructor(pid: Readonly<{ readonly value: number }>) {
		this.value = pid.value;
		Object.freeze(this);
	}

	private static keepAlive(): void {
		process.listenerCount("SIGTERM");
	}

	private killProcess(
		resume: (effect: Effect.Effect<ProcessId, Error>) => void,
	): void {
		process.once("SIGTERM", ProcessId.keepAlive);
		treeKill(this.value, "SIGTERM", (err?: Error) => {
			process.off("SIGTERM", ProcessId.keepAlive);
			if (err !== undefined) {
				resume(Effect.fail(err));
				return;
			}
			resume(Effect.succeed(this));
		});
	}

	static read(pidFile: DirectoryPath): Effect.Effect<ProcessId, Error> {
		const radix = 10;
		return Effect.try(() =>
			Number.parseInt(
				pidFile.format((raw) => readFileSync(raw, "utf8")).trim(),
				radix,
			),
		).pipe(
			Effect.flatMap((parsed) => {
				if (Number.isInteger(parsed) && parsed > 0) {
					return Effect.succeed(new ProcessId({ value: parsed }));
				}
				return Effect.fail(new Error("invalid pid"));
			}),
		);
	}

	terminateTree(): Effect.Effect<ProcessId, Error> {
		return Effect.callback((resume) => {
			this.killProcess(resume);
		});
	}
}

Object.freeze(ProcessId);

export { ProcessId };
