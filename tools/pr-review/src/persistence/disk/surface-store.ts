import { Effect } from "effect";
import { HostError, type NotValid } from "../../domain/errors.ts";
import type { PackagedChange } from "../../domain/packaged-change.ts";
import type { SurfacePersistence } from "../../domain/persistance.ts";
import type { Session } from "../../domain/session.ts";
import type { Surface } from "../../domain/surface.ts";
import { WritableDir } from "../../domain/writable-dir.ts";
import { unpackChange } from "./change-unpacker.ts";
import { readDiffSurface } from "./diff-pages.ts";

const surfaceStore: SurfacePersistence = {
	read: (session: Session): Effect.Effect<Surface, NotValid> =>
		readDiffSurface(session.directory()),
	write: (
		session: Session,
		change: PackagedChange,
	): Effect.Effect<Session, HostError> =>
		unpackChange(change, WritableDir.verified(session.directory())).pipe(
			Effect.mapError((err) => HostError.adopt(err)),
			Effect.as(session),
		),
};

export { surfaceStore };
