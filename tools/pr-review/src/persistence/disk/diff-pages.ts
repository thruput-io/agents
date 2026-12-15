import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { unzipSync } from "fflate";
import { NoPage, NotValid } from "../../domain/errors.ts";
import { Forward } from "../../domain/forward.ts";
import type { PageStanding, Pages } from "../../domain/pages.ts";
import type { Surface } from "../../domain/surface.ts";
import type { Verdict } from "../../generated/domain/domain.g.ts";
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

const pagesForFile = (
	filepath: string,
	baseFiles: ExtractedFiles,
	headFiles: ExtractedFiles,
): readonly Surface[] => {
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

const readPages = async (directory: string): Promise<readonly Surface[]> => {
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
		.flatMap((filepath) => pagesForFile(filepath, baseFiles, headFiles));
};

const checkOnSurface = (
	load: () => Effect.Effect<readonly Surface[], NoPage>,
	verdict: Verdict,
): Effect.Effect<Verdict, NotValid> => {
	if (verdict.type !== "violation") {
		return Effect.succeed(verdict);
	}

	return load().pipe(
		Effect.mapError((): NotValid => NotValid),
		Effect.filterOrFail(
			(surfaces) => surfaces.some((surface) => surface.covers(verdict.anchor)),
			(): NotValid => NotValid,
		),
		Effect.map((): Verdict => verdict),
	);
};

const pagesIn = (directory: string): Pages => {
	const load = (): Effect.Effect<readonly Surface[], NoPage> =>
		Effect.tryPromise(() => readPages(directory)).pipe(
			Effect.mapError((err: Error): NoPage => NoPage.fromCause(err)),
		);
	const total = (): Effect.Effect<readonly Forward[], NoPage> =>
		load().pipe(Effect.map((pages) => pages.map(() => Forward.create())));
	const at = (steps: readonly Forward[]): Effect.Effect<Surface, NoPage> =>
		load().pipe(
			Effect.flatMap((pages) =>
				Effect.fromNullishOr(pages[steps.length - 1]).pipe(
					Effect.mapError(() => NoPage),
				),
			),
		);

	return {
		total,
		at,
		viewAt: (steps: readonly Forward[]): Effect.Effect<PageStanding, NoPage> =>
			Effect.all([at(steps), total()]).pipe(
				Effect.map(([surface, all]): PageStanding => [steps, all, surface]),
			),
		onSurface: (verdict: Verdict): Effect.Effect<Verdict, NotValid> =>
			checkOnSurface(load, verdict),
	};
};

export type { ExtractedFiles };
export { pagesIn };
