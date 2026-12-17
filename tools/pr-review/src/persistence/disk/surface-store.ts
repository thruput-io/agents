import { access, constants } from "node:fs/promises";
import { Effect } from "effect";
import type { DirectoryPath } from "../../domain/directory-path.ts";
import {
	type HostError,
	type NotValid,
	WorkdirFailed,
} from "../../domain/errors.ts";
import type { PackagedChange } from "../../domain/packaged-change.ts";
import type { SurfacePersistence } from "../../domain/persistance.ts";
import type { Surface } from "../../domain/surface.ts";
import { WritableDir } from "../../domain/writable-dir.ts";
import { unpackChange } from "./change-unpacker.ts";
import { readDiffSurface } from "./diff-pages.ts";

const toWorkdirFailed = (err: Error): WorkdirFailed =>
	WorkdirFailed.fromCause(err);

const verifyWritable = (
	dir: DirectoryPath,
): Effect.Effect<WritableDir, WorkdirFailed> =>
	Effect.tryPromise(() =>
		dir.format((raw) => access(raw, constants.W_OK)),
	).pipe(
		Effect.mapError(toWorkdirFailed),
		Effect.map(() => WritableDir.verified(dir)),
	);

const surfaceStore: SurfacePersistence = {
	read: (dir: DirectoryPath): Effect.Effect<Surface, NotValid> =>
		readDiffSurface(dir),
	write: (
		workdir: DirectoryPath,
		change: PackagedChange,
	): Effect.Effect<DirectoryPath, HostError | WorkdirFailed> =>
		verifyWritable(workdir).pipe(
			Effect.flatMap((dest: WritableDir) => unpackChange(change, dest)),
		),
};

export { surfaceStore };
