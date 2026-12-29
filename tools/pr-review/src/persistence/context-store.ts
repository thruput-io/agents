import { readFile, rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Effect } from "effect";
import { parse as parseYaml, stringify } from "yaml";
import checkout from "../../schemas/checkout.json" with { type: "json" };
import { NotValid } from "../domain/errors.ts";
import { FullContext } from "../domain/full-context.ts";
import type { ContextReader } from "../domain/persistance.ts";
import type { Session } from "../domain/session.ts";
import { FullContextManifest } from "../generated/domain/domain.g.ts";

const writeManifest = async (
	session: Session,
	manifest: FullContextManifest,
): Promise<void> => {
	const validated = FullContextManifest.decode(manifest);
	const dir = session.directory().format((rawPath) => resolve(rawPath));
	const tmpFile = resolve(dir, checkout.contextTmpFile);
	const destFile = resolve(dir, checkout.contextFile);
	await writeFile(tmpFile, stringify(validated));
	await rename(tmpFile, destFile);
};

const initializeContext = async (session: Session): Promise<void> => {
	await writeManifest(session, { files: [] });
};

const readRawManifest = async (
	session: Session,
): Promise<FullContextManifest> => {
	const dir = session.directory().format((rawPath) => resolve(rawPath));
	const bytes = await readFile(resolve(dir, checkout.contextFile));
	const rawText = await new Response(bytes).text();
	return FullContextManifest.decode(parseYaml(rawText));
};

const contextStore: ContextReader = {
	read: (session: Session): Effect.Effect<FullContext, NotValid> =>
		Effect.tryPromise(() => readRawManifest(session)).pipe(
			Effect.mapError((err: Error): NotValid => NotValid.fromCause(err)),
			Effect.map((manifest) => FullContext.of(manifest)),
		),
};

export { contextStore, initializeContext };
