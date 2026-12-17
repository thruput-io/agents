import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { unzipSync } from "fflate";
import type { DirectoryPath } from "../../domain/directory-path.ts";
import { NotValid } from "../../domain/errors.ts";
import { Surface } from "../../domain/surface.ts";
import type { SurfaceFile } from "../../generated/domain/domain.g.ts";
import { surfaceForFile } from "./surface-fragments.ts";

type ExtractedFiles = Readonly<Record<string, Uint8Array>>;

const BASE_ARCHIVE = "base.zip";
const REPO_DIR = "repo";
const decoder = new TextDecoder();

const sameBytes = (
	left: Uint8Array | undefined,
	right: Uint8Array | undefined,
): boolean => {
	if (left === undefined || right === undefined) {
		return left === right;
	}

	return (
		left.byteLength === right.byteLength &&
		left.every((byte: number, index: number) => byte === right[index])
	);
};

const textOf = (bytes: Uint8Array | undefined): string => {
	if (bytes === undefined) {
		return "";
	}

	return decoder.decode(bytes);
};

const relPath = (prefix: string, name: string): string => {
	if (prefix.length === 0) {
		return name;
	}

	return `${prefix}/${name}`;
};

const walkFiles = async (
	root: string,
	prefix: string,
): Promise<readonly (readonly [string, Uint8Array])[]> => {
	const entries = await readdir(join(root, prefix), { withFileTypes: true });
	const nested = await Promise.all(
		entries.map(async (entry) => {
			const rel = relPath(prefix, entry.name);

			if (entry.isDirectory()) {
				return walkFiles(root, rel);
			}

			return [[rel, await readFile(join(root, rel))] as const];
		}),
	);

	return nested.flat();
};

const surfaceFilesFor = (
	filepath: string,
	baseFiles: ExtractedFiles,
	headFiles: ExtractedFiles,
): readonly SurfaceFile[] => {
	const headBytes = headFiles[filepath];

	if (headBytes === undefined) {
		return [];
	}

	return surfaceForFile(
		filepath,
		textOf(baseFiles[filepath]),
		textOf(headBytes),
	);
};

const readSurfaceFiles = async (
	directory: string,
): Promise<readonly SurfaceFile[]> => {
	const [baseBytes, headEntries] = await Promise.all([
		readFile(join(directory, BASE_ARCHIVE)),
		walkFiles(join(directory, REPO_DIR), ""),
	]);
	const baseFiles: ExtractedFiles = Object.fromEntries(
		Object.entries(unzipSync(baseBytes)).filter(
			([name]) =>
				!(name.endsWith("/") || name === ".git" || name.startsWith(".git/")),
		),
	);
	const headFiles: ExtractedFiles = Object.fromEntries(headEntries);
	const paths = [
		...new Set([...Object.keys(baseFiles), ...Object.keys(headFiles)]),
	].sort((left, right) => left.localeCompare(right));

	return paths
		.filter((filepath) => !sameBytes(baseFiles[filepath], headFiles[filepath]))
		.flatMap((filepath) => surfaceFilesFor(filepath, baseFiles, headFiles));
};

const readDiffSurface = (
	directory: DirectoryPath,
): Effect.Effect<Surface, NotValid> =>
	Effect.tryPromise(() => directory.format(readSurfaceFiles)).pipe(
		Effect.mapError((err: Error): NotValid => NotValid.fromCause(err)),
		Effect.map(Surface.of),
	);

export type { ExtractedFiles };
export { readDiffSurface };
