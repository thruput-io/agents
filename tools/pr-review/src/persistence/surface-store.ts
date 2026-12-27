import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { structuredPatch } from "diff";
import { Effect } from "effect";
import { unzipSync } from "fflate";
import type { DirectoryPath } from "../domain/directory-path.ts";
import { HostError, NotValid } from "../domain/errors.ts";
import type { PackagedChange } from "../domain/packaged-change.ts";
import type { ChangePersistence } from "../domain/persistance.ts";
import type { Session } from "../domain/session.ts";
import { Surface } from "../domain/surface.ts";
import type { SurfaceFile } from "../generated/domain/domain.g.ts";

const BASE_ARCHIVE = "base.zip";
const REPO_DIR = "repo";
const decoder = new TextDecoder();

const collectHunkLines = (
	path: string,
	newStart: number,
	lines: readonly string[],
): { readonly idToReportViolationOn: string; readonly text: string }[] => {
	let lineNo = newStart;
	const added: { idToReportViolationOn: string; text: string }[] = [];
	for (const line of lines) {
		if (line.startsWith("+")) {
			added.push({
				idToReportViolationOn: `${path}:${lineNo}`,
				text: line.slice(1),
			});
			lineNo += 1;
		} else if (!line.startsWith("-")) {
			lineNo += 1;
		}
	}
	return added;
};

const diffToSurfaceFiles = (
	path: string,
	baseText: string,
	headText: string,
): readonly SurfaceFile[] => {
	if (headText === baseText) {
		return [];
	}
	const fragments: SurfaceFile["fragments"] = structuredPatch(
		path,
		path,
		baseText,
		headText,
	)
		.hunks.map((hunk) => collectHunkLines(path, hunk.newStart, hunk.lines))
		.filter((added) => added.length > 0)
		.map((lines) => ({
			kind: "surface" as const,
			side: "head" as const,
			lines,
		}));
	if (fragments.length === 0) {
		return [];
	}
	return [{ path, fragments }];
};

const readSurface = async (dir: DirectoryPath): Promise<Surface> => {
	const base = unzipSync(
		await dir.child(BASE_ARCHIVE).format((raw) => readFile(raw)),
	);
	const repoRoot = dir.child(REPO_DIR).format((raw) => raw);
	const headNames = (
		await readdir(repoRoot, { recursive: true, withFileTypes: true })
	)
		.filter((e) => e.isFile())
		.map((e) => join(e.parentPath.slice(repoRoot.length + 1), e.name))
		.sort();
	const files = (
		await Promise.all(
			headNames.map(async (path): Promise<readonly SurfaceFile[]> => {
				const headText = await readFile(join(repoRoot, path), "utf8");
				const baseEntry = base[path];
				let baseText = "";
				if (baseEntry !== undefined) {
					baseText = decoder.decode(baseEntry);
				}
				return diffToSurfaceFiles(path, baseText, headText);
			}),
		)
	).flat();
	return Surface.of(files);
};

const writeHeadFiles = async (
	repoRoot: string,
	entries: readonly (readonly [string, Uint8Array])[],
): Promise<void> => {
	await Promise.all(
		entries
			.filter(([name]) => !(name.endsWith("/") || name.startsWith(".git/")))
			.map(async ([name, bytes]) => {
				const out = resolve(repoRoot, name);
				await mkdir(dirname(out), { recursive: true });
				await writeFile(out, bytes);
			}),
	);
};

const writeArchives = async (
	dir: DirectoryPath,
	repoRoot: string,
	pair: Parameters<Parameters<PackagedChange["archives"]>[0]>[0],
): Promise<void> => {
	const writeBase = (bytes: Uint8Array): Promise<void> =>
		dir.child(BASE_ARCHIVE).format((raw) => writeFile(raw, bytes));
	await pair[1].readBytes(writeBase);
	const entries = pair[2].readBytes((b) => Object.entries(unzipSync(b)));
	await writeHeadFiles(repoRoot, entries);
};

const surfaceStore: ChangePersistence = {
	read: (session: Session): Effect.Effect<Surface, NotValid> =>
		Effect.tryPromise(() => readSurface(session.directory())).pipe(
			Effect.mapError((err: Error) => NotValid.fromCause(err)),
		),
	write: (
		session: Session,
		change: PackagedChange,
	): Effect.Effect<Session, HostError> =>
		Effect.tryPromise(async () => {
			const dir = session.directory();
			const repoRoot = dir.child(REPO_DIR).format((raw) => resolve(raw));
			await mkdir(repoRoot, { recursive: true });
			await change.archives((pair) => writeArchives(dir, repoRoot, pair));
			return session;
		}).pipe(Effect.mapError((err: Error) => HostError.adopt(err))),
};

export { surfaceStore };
