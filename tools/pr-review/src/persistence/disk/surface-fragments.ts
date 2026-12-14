import { structuredPatch } from "diff";
import { Page } from "../../domain/page.ts";
import { SurfaceFile } from "../../generated/domain/domain.g.ts";

type SurfaceFragmentItem = SurfaceFile["fragments"][number];

interface SurfaceLineItem {
	readonly idToReportViolationOn: string;
	readonly text: string;
}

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

const buildFragments = (
	filepath: string,
	headLines: readonly string[],
	added: ReadonlySet<number>,
): SurfaceFragmentItem[] => {
	const fragments: SurfaceFragmentItem[] = [];
	let surfaceRun: SurfaceLineItem[] = [];
	let contextRun: string[] = [];

	const flushSurface = (): void => {
		if (surfaceRun.length > 0) {
			fragments.push({ kind: "surface", side: "head", lines: surfaceRun });
			surfaceRun = [];
		}
	};

	const flushContext = (): void => {
		if (contextRun.length > 0) {
			fragments.push({ kind: "context", lines: contextRun });
			contextRun = [];
		}
	};

	headLines.forEach((text, index) => {
		const lineNumber = index + 1;

		if (added.has(lineNumber)) {
			flushContext();
			surfaceRun.push({
				idToReportViolationOn: `${filepath}:${lineNumber}`,
				text,
			});
		} else {
			flushSurface();
			contextRun.push(text);
		}
	});
	flushSurface();
	flushContext();

	return fragments;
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

	return [
		Page.of(
			SurfaceFile.decode({
				path: filepath,
				fragments: buildFragments(filepath, linesOf(headText), added),
			}),
		),
	];
};

export { surfaceForFile };
