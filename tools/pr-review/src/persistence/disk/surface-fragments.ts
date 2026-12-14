import { type StructuredPatchHunk, structuredPatch } from "diff";
import { Anchor } from "../../domain/anchor.ts";
import { Page } from "../../domain/page.ts";
import { SurfaceHunk } from "../../domain/surface-hunk.ts";
import { SurfaceLine } from "../../domain/surface-line.ts";

interface HunkState {
	readonly oldLine: number;
	readonly newLine: number;
	readonly lines: readonly SurfaceLine[];
}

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

const surfaceForFile = (
	filepath: string,
	baseText: string,
	headText: string,
): readonly Page[] => {
	const { hunks } = structuredPatch(filepath, filepath, baseText, headText);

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

export { surfaceForFile };
