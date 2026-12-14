import { structuredPatch } from "diff";
import { Anchor } from "../../domain/anchor.ts";
import { Page } from "../../domain/page.ts";
import { SurfaceHunk } from "../../domain/surface-hunk.ts";
import { SurfaceLine } from "../../domain/surface-line.ts";

const addedLineNumbers = (
	filepath: string,
	baseText: string,
	headText: string,
): ReadonlySet<number> => {
	const { hunks } = structuredPatch(filepath, filepath, baseText, headText);
	const added = new Set<number>();

	for (const hunk of hunks) {
		let headLine = hunk.newStart;

		for (const raw of hunk.lines) {
			if (raw.startsWith("+")) {
				added.add(headLine);
				headLine += 1;
			} else if (raw.startsWith(" ")) {
				headLine += 1;
			}
		}
	}

	return added;
};

const linesOf = (text: string): readonly string[] => {
	const raw = text.split("\n");

	if (raw.at(-1) === "") {
		return raw.slice(0, -1);
	}

	return raw;
};

const buildHunks = (
	filepath: string,
	headLines: readonly string[],
	added: ReadonlySet<number>,
): SurfaceHunk[] => {
	const hunks: SurfaceHunk[] = [];
	let surfaceRun: SurfaceLine[] = [];
	let contextRun: SurfaceLine[] = [];

	const flush = (run: SurfaceLine[]): void => {
		if (run.length > 0) {
			hunks.push(SurfaceHunk.of(run));
		}
	};

	headLines.forEach((text, index) => {
		const anchor = Anchor.of(`${filepath}:${index + 1}`);

		if (added.has(index + 1)) {
			flush(contextRun);
			contextRun = [];
			surfaceRun.push(SurfaceLine.added(anchor, text));
		} else {
			flush(surfaceRun);
			surfaceRun = [];
			contextRun.push(SurfaceLine.context(anchor, anchor, text));
		}
	});
	flush(surfaceRun);
	flush(contextRun);

	return hunks;
};

const surfaceForFile = (
	filepath: string,
	baseText: string,
	headText: string,
): readonly Page[] => {
	if (headText.length === 0) {
		return [];
	}

	const added = addedLineNumbers(filepath, baseText, headText);

	if (added.size === 0) {
		return [];
	}

	return [Page.of(filepath, buildHunks(filepath, linesOf(headText), added))];
};

export { surfaceForFile };
