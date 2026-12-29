import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import { zipSync } from "fflate";
import { Anchor } from "../domain/anchor.ts";
import { Archive } from "../domain/archive.ts";
import { DirectoryPath } from "../domain/directory-path.ts";
import { Forward } from "../domain/forward.ts";
import { PackagedChange } from "../domain/packaged-change.ts";
import { PriorReview } from "../domain/prior-review.ts";
import { ReviewThreads } from "../domain/review-threads.ts";
import { Session } from "../domain/session.ts";
import type { Surface } from "../domain/surface.ts";
import { TargetUrl } from "../domain/target-url.ts";
import type {
	ChangedFilesManifestOutput,
	ReviewThreadRecordOutput,
	SurfaceFile,
} from "../generated/domain/domain.g.ts";
import { surfaceStore } from "./surface-store.ts";
import { threadStore } from "./thread-store.ts";

const PRIOR_CHANGED_LINE = 2;
const SIBLING_LINE = 3;
const NEW_HEAD_LINE = 4;

const encodeZip = (files: Readonly<Record<string, string>>): Archive =>
	Archive.of(
		zipSync(
			Object.fromEntries(
				Object.entries(files).map(([name, text]) => [
					name,
					new TextEncoder().encode(text),
				]),
			),
		),
	);

const writeReReview = async (
	archives: readonly [Archive, Archive, Archive],
	threads: ReviewThreads,
): Promise<Session> => {
	const raw = await mkdtemp(join(tmpdir(), "rereview-surface-"));
	const session = Session.of(
		Effect.runSync(DirectoryPath.from(raw)),
		TargetUrl.of("https://github.com/o/r/pull/12"),
	);
	const change = PackagedChange.of(
		session.targetUrl(),
		archives[0],
		archives[2],
	).withPrior(PriorReview.of(archives[1], threads));
	await Effect.runPromise(surfaceStore.write(session, change));
	return session;
};

const pathsOf = (surface: Surface): readonly string[] => {
	const out: ChangedFilesManifestOutput[] = [];
	surface.deliverPathsTo({
		acceptPaths: (manifest: ChangedFilesManifestOutput): void => {
			out.push(manifest);
		},
	});
	return out.flatMap((item) => item.changedFiles);
};

const checkAnchor = (
	surface: Surface,
	file: string,
	line: number,
): Promise<boolean> =>
	Effect.runPromise(
		surface.anchor(Anchor.line({ file, line })).pipe(
			Effect.map((): boolean => true),
			Effect.catch((): Effect.Effect<boolean> => Effect.succeed(false)),
		),
	);

const expectedMixedFragments: SurfaceFile["fragments"] = [
	{
		kind: "context",
		lines: ["const header = 0;", "const oldHunk = 1;", "const end = 9;"],
	},
	{
		kind: "surface",
		side: "head",
		lines: [
			{ idToReportViolationOn: "src/mixed.ts:4", text: "const newHunk = 2;" },
		],
	},
];

const sampleArchives = (): readonly [Archive, Archive, Archive] => [
	encodeZip({
		"src/unchanged.ts": "export const u = 1;\n",
		"src/mixed.ts": "const header = 0;\nconst end = 9;\n",
		"src/reverted.ts": "export const r = 0;\n",
	}),
	encodeZip({
		"src/unchanged.ts":
			"export const u = 1;\nexport const oldA = 2;\nexport const oldB = 3;\n",
		"src/mixed.ts": "const header = 0;\nconst oldHunk = 1;\nconst end = 9;\n",
		"src/reverted.ts": "export const r = 1;\n",
	}),
	encodeZip({
		"src/unchanged.ts":
			"export const u = 1;\nexport const oldA = 2;\nexport const oldB = 3;\n",
		"src/mixed.ts":
			"const header = 0;\nconst oldHunk = 1;\nconst end = 9;\nconst newHunk = 2;\n",
		"src/reverted.ts": "export const r = 0;\n",
		"src/brand-new.ts": "export const n = 5;\n",
	}),
];

it("excludes unchanged files and hunks since prior-head on re-review", async () => {
	const session = await writeReReview(sampleArchives(), ReviewThreads.empty());
	const surface = await Effect.runPromise(surfaceStore.read(session));
	const page = await Effect.runPromise(
		surface.page([Forward.create(), Forward.create()]),
	);
	const anchorChecks = await Promise.all([
		checkAnchor(surface, "src/mixed.ts", PRIOR_CHANGED_LINE),
		checkAnchor(surface, "src/mixed.ts", NEW_HEAD_LINE),
	]);

	assert.deepEqual(
		[pathsOf(surface), page[2].fragments, anchorChecks],
		[
			["src/brand-new.ts", "src/mixed.ts"],
			expectedMixedFragments,
			[false, true],
		],
	);
});

const retainedThreads: readonly ReviewThreadRecordOutput[] = [
	{
		status: "retained",
		id: "t-line",
		ruleId: "No silent catch",
		anchor: { file: "src/unchanged.ts", line: PRIOR_CHANGED_LINE },
	},
	{
		status: "retained",
		id: "t-file",
		ruleId: "Single-purpose components",
		anchor: { file: "src/mixed.ts" },
	},
];

const settledThreads: readonly ReviewThreadRecordOutput[] = [
	{
		status: "settled",
		id: "t-line",
		ruleId: "No silent catch",
		anchor: { file: "src/unchanged.ts", line: PRIOR_CHANGED_LINE },
	},
	{
		status: "capped",
		id: "t-file",
		ruleId: "Single-purpose components",
		anchor: { file: "src/mixed.ts" },
	},
];

it("retains full base..head hunks of active threads until settled or capped", async () => {
	const session = await writeReReview(
		sampleArchives(),
		ReviewThreads.of({ threads: [...retainedThreads] }),
	);
	const before = await Effect.runPromise(surfaceStore.read(session));
	const beforeChecks = await Promise.all([
		checkAnchor(before, "src/unchanged.ts", SIBLING_LINE),
		checkAnchor(before, "src/mixed.ts", PRIOR_CHANGED_LINE),
	]);
	await Effect.runPromise(
		threadStore.write(
			session,
			ReviewThreads.of({ threads: [...settledThreads] }),
		),
	);
	const after = await Effect.runPromise(surfaceStore.read(session));
	const afterChecks = await Promise.all([
		checkAnchor(after, "src/unchanged.ts", SIBLING_LINE),
		checkAnchor(after, "src/mixed.ts", PRIOR_CHANGED_LINE),
	]);

	assert.deepEqual(
		[pathsOf(before), beforeChecks, pathsOf(after), afterChecks],
		[
			["src/brand-new.ts", "src/mixed.ts", "src/unchanged.ts"],
			[true, true],
			["src/brand-new.ts", "src/mixed.ts"],
			[false, false],
		],
	);
});
