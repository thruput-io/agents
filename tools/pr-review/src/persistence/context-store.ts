import fs from "node:fs";
import { readFile, rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Effect } from "effect";
import git from "isomorphic-git";
import { parse as parseYaml, stringify } from "yaml";
import checkout from "../../schemas/checkout.json" with { type: "json" };
import type { ContextSelection } from "../domain/context-selection.ts";
import { NotValid } from "../domain/errors.ts";
import { FullContext } from "../domain/full-context.ts";
import type { ContextPersistence } from "../domain/persistance.ts";
import type { Session } from "../domain/session.ts";
import {
	type ContextFile,
	FullContextManifest,
	type FullContextManifestOutput,
	type RequestedContextOutput,
} from "../generated/domain/domain.g.ts";
import { LINE_CONTENT } from "./file-surface-diff.ts";

const writeManifest = async (
	session: Session,
	manifest: FullContextManifest,
): Promise<FullContextManifestOutput> => {
	const validated = FullContextManifest.decode(manifest);
	const dir = session.directory().format((rawPath) => resolve(rawPath));
	const tmpFile = resolve(dir, checkout.contextTmpFile);
	const destFile = resolve(dir, checkout.contextFile);
	await writeFile(tmpFile, stringify(validated));
	await rename(tmpFile, destFile);
	return validated;
};

const initializeContext = async (session: Session): Promise<void> => {
	await writeManifest(session, { files: [] });
};

const readRawManifest = async (
	session: Session,
): Promise<FullContextManifestOutput> => {
	const dir = session.directory().format((rawPath) => resolve(rawPath));
	const bytes = await readFile(resolve(dir, checkout.contextFile));
	const rawText = await new Response(bytes).text();
	return FullContextManifest.decode(parseYaml(rawText));
};

const writeSelected = async (
	session: Session,
	selection: ContextSelection,
): Promise<FullContext> => {
	const dir = session
		.directory()
		.child(checkout.repoDir)
		.format((rawPath) => resolve(rawPath));
	const oid = await git.resolveRef({ fs, dir, ref: checkout.headRef });
	const batches: RequestedContextOutput[] = [];
	const target = {
		acceptRequested: (requested: RequestedContextOutput): void => {
			batches.push(requested);
		},
	};
	selection.deliverTo(target);
	const paths = batches.flatMap((batch) => batch.paths);
	const files = await Promise.all(
		paths.map(async (filepath): Promise<ContextFile> => {
			const { blob } = await git.readBlob({ fs, dir, oid, filepath });
			const text = await new Response(blob).text();
			const lines = Array.from(text.matchAll(LINE_CONTENT), (hit) => hit[0]);
			return { path: filepath, lines };
		}),
	);
	return FullContext.of(await writeManifest(session, { files }));
};

const contextStore: ContextPersistence = {
	read: (session: Session): Effect.Effect<FullContext, NotValid> =>
		Effect.tryPromise(() => readRawManifest(session)).pipe(
			Effect.mapError((err: Error): NotValid => NotValid.fromCause(err)),
			Effect.map((manifest) => FullContext.of(manifest)),
		),
	write: (
		session: Session,
		selection: ContextSelection,
	): Effect.Effect<FullContext, NotValid> =>
		Effect.tryPromise(() => writeSelected(session, selection)).pipe(
			Effect.mapError((err: Error): NotValid => NotValid.fromCause(err)),
		),
};

export { contextStore, initializeContext };
