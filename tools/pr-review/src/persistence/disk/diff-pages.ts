import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { type StructuredPatchHunk, structuredPatch } from "diff";
import { Effect } from "effect";
import { unzipSync } from "fflate";
import { Anchor } from "../../domain/anchor.ts";
import { NoPage } from "../../domain/errors.ts";
import { Forward } from "../../domain/forward.ts";
import { Page } from "../../domain/page.ts";
import { PageView } from "../../domain/page-view.ts";
import type { Pages } from "../../domain/pages.ts";
import { SurfaceHunk } from "../../domain/surface-hunk.ts";
import { SurfaceLine } from "../../domain/surface-line.ts";

type ExtractedFiles = Readonly<Record<string, Uint8Array>>;

interface HunkState {
	readonly oldLine: number;
	readonly newLine: number;
	readonly lines: readonly SurfaceLine[];
}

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

const anchorAt = (filepath: string, line: number): Anchor =>
	Anchor.of(`${filepath}:${line}`);

const appendLine = (
	state: HunkState,
	[oldStep, newStep]: readonly [number, number],
	line: SurfaceLine,
): HunkState => ({
	oldLine: state.oldLine + oldStep,
	newLine: state.newLine + newStep,
	lines: [...state.lines, line],
});

const stepLine = (
	filepath: string,
	state: HunkState,
	raw: string,
): HunkState => {
	const [prefix] = raw;
	const text = raw.slice(1);
	if (prefix === "+") {
		return appendLine(
			state,
			[0, 1],
			SurfaceLine.added(anchorAt(filepath, state.newLine), text),
		);
	}
	if (prefix === "-") {
		return appendLine(
			state,
			[1, 0],
			SurfaceLine.removed(anchorAt(filepath, state.oldLine), text),
		);
	}
	if (prefix === " ") {
		return appendLine(
			state,
			[1, 1],
			SurfaceLine.context(
				anchorAt(filepath, state.oldLine),
				anchorAt(filepath, state.newLine),
				text,
			),
		);
	}
	return state;
};

const hunkToDomain = (
	filepath: string,
	hunk: StructuredPatchHunk,
): SurfaceHunk =>
	SurfaceHunk.of(
		hunk.lines.reduce<HunkState>(
			(state, raw) => stepLine(filepath, state, raw),
			{ oldLine: hunk.oldStart, newLine: hunk.newStart, lines: [] },
		).lines,
	);

const pagesForFile = (
	filepath: string,
	baseFiles: ExtractedFiles,
	headFiles: ExtractedFiles,
): readonly Page[] => {
	const { hunks } = structuredPatch(
		filepath,
		filepath,
		textOf(baseFiles[filepath]),
		textOf(headFiles[filepath]),
	);
	if (hunks.length === 0) {
		return [];
	}
	return [
		Page.of(
			filepath,
			hunks.map((hunk) => hunkToDomain(filepath, hunk)),
		),
	];
};

const readPages = async (directory: string): Promise<readonly Page[]> => {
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

const pagesIn = (directory: string): Pages => {
	const load = (): Effect.Effect<readonly Page[], NoPage> =>
		Effect.tryPromise({ try: () => readPages(directory), catch: () => NoPage });
	const total = (): Effect.Effect<readonly Forward[], NoPage> =>
		load().pipe(Effect.map((pages) => pages.map(() => Forward.create())));
	const at = (steps: readonly Forward[]): Effect.Effect<Page, NoPage> =>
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
		viewAt: (steps: readonly Forward[]): Effect.Effect<PageView, NoPage> =>
			Effect.all([at(steps), total()]).pipe(
				Effect.map(([page, all]) => PageView.of(page, steps, all)),
			),
	};
};

export type { ExtractedFiles };
export { pagesIn };
