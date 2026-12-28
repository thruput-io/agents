import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { diffLines } from "diff";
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
const TRAILING_CR = /\r$/u;
const decoder = new TextDecoder();

const splitPartLines = (value: string): string[] => {
	let stripped = value;
	if (value.endsWith("\n")) {
		stripped = value.slice(0, -1);
	}
	return stripped.split("\n").map((line) => line.replace(TRAILING_CR, ""));
};

const toSurfaceFragment = (
	path: string,
	startLine: number,
	lines: readonly string[],
): SurfaceFile["fragments"][number] => ({
	kind: "surface",
	side: "head",
	lines: lines.map((text, index) => ({
		idToReportViolationOn: `${path}:${startLine + index}`,
		text,
	})),
});

const toFragment = (
	path: string,
	startLine: number,
	part: { readonly added?: boolean; readonly value: string },
): {
	readonly fragment: SurfaceFile["fragments"][number];
	readonly count: number;
} => {
	const lines = splitPartLines(part.value);
	if (part.added) {
		return {
			fragment: toSurfaceFragment(path, startLine, lines),
			count: lines.length,
		};
	}
	return { fragment: { kind: "context", lines }, count: lines.length };
};

const collectFragments = (
	path: string,
	baseText: string,
	headText: string,
): SurfaceFile["fragments"] => {
	const fragments: SurfaceFile["fragments"] = [];
	let lineNo = 1;
	for (const part of diffLines(baseText, headText)) {
		if (!part.removed) {
			const next = toFragment(path, lineNo, part);
			fragments.push(next.fragment);
			lineNo += next.count;
		}
	}
	return fragments;
};

const diffToSurfaceFiles = (
	path: string,
	baseText: string,
	headText: string,
): readonly SurfaceFile[] => {
	if (headText === baseText) {
		return [];
	}
	const fragments = collectFragments(path, baseText, headText);
	if (!fragments.some((fragment) => fragment.kind === "surface")) {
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
