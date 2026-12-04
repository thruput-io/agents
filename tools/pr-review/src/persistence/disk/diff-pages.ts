import { type StructuredPatchHunk, structuredPatch } from "diff";
import { Effect } from "effect";
import {
	decodePage,
	hostError,
} from "../../codecs/persistence/session-place.ts";
import type { HostError, Page } from "../../domain/index.ts";

type ExtractedFiles = Readonly<Record<string, Uint8Array>>;

const decoder = new TextDecoder();

const sameBytes = (
	left: Uint8Array | undefined,
	right: Uint8Array,
): boolean => {
	if (left === undefined || left.byteLength !== right.byteLength) {
		return false;
	}

	return left.every((byte: number, index: number) => byte === right[index]);
};

const textOf = (bytes: Uint8Array | undefined): string => {
	if (bytes === undefined) {
		return "";
	}

	return decoder.decode(bytes);
};

const hunkLines = (
	filepath: string,
	hunk: StructuredPatchHunk,
): readonly string[] => {
	const output: string[] = [];
	let lineNumber = hunk.newStart;

	for (const line of hunk.lines) {
		if (line.startsWith("+")) {
			output.push(`${filepath}:${lineNumber}\t${line.slice(1)}`);
			lineNumber += 1;
		} else if (line.startsWith(" ")) {
			output.push(`\t${line.slice(1)}`);
			lineNumber += 1;
		}
	}

	return output;
};

const pageForFile =
	(baseFiles: ExtractedFiles) =>
	([filepath, headBytes]: readonly [string, Uint8Array]): Effect.Effect<
		readonly Page[],
		HostError
	> => {
		const baseBytes = baseFiles[filepath];

		if (sameBytes(baseBytes, headBytes)) {
			return Effect.succeed([]);
		}

		const patch = structuredPatch(
			filepath,
			filepath,
			textOf(baseBytes),
			textOf(headBytes),
		);
		const text = patch.hunks
			.flatMap((hunk: StructuredPatchHunk) => hunkLines(filepath, hunk))
			.join("\n");

		if (text.length === 0) {
			return Effect.succeed([]);
		}

		return decodePage(text).pipe(
			Effect.map((page: Page): readonly Page[] => [page]),
			Effect.mapError(hostError),
		);
	};

const diffPages = (
	baseFiles: ExtractedFiles,
	headFiles: ExtractedFiles,
): Effect.Effect<readonly Page[], HostError> => {
	const entries = Object.entries(headFiles).sort(([left], [right]) =>
		left.localeCompare(right),
	);

	return Effect.all(entries.map(pageForFile(baseFiles))).pipe(
		Effect.map((groups: readonly (readonly Page[])[]): readonly Page[] =>
			groups.flat(),
		),
	);
};

export type { ExtractedFiles };
export { diffPages };
