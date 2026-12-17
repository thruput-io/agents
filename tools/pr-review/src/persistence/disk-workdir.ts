import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { Effect } from "effect";
import { WorkdirFailed } from "../domain/errors.ts";
import type { Persistence } from "../domain/persistance.ts";
import { type ProbeDir, ProbeImpl } from "../domain/probe-dir.ts";
import type { ValidatedWorkdir } from "../domain/validated-workdir.ts";
import type { Workdir } from "../domain/workdir.ts";
import type { ProbeId } from "../generated/domain/domain.g.ts";
import { diskPersistence } from "./persistance.ts";

const validatedAt = (
	dir: string,
	persistence: Persistence,
): ValidatedWorkdir => ({
	probe: (handle: ProbeId): ProbeDir =>
		new ProbeImpl(
			[handle, dir],
			pathToFileURL(join(dir, handle, "ledger.json")),
			persistence,
		),
});

const diskWorkdir = (
	path: string,
	persistence: Persistence = diskPersistence,
): Workdir => ({
	ensure: (): Effect.Effect<ValidatedWorkdir, WorkdirFailed> =>
		Effect.tryPromise({
			try: async (): Promise<ValidatedWorkdir> => {
				await mkdir(path, { recursive: true });
				return validatedAt(path, persistence);
			},
			catch: (): WorkdirFailed => WorkdirFailed,
		}),
});

export { diskWorkdir };
