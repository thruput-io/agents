import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import type {
	ChangedFilesManifestOutput,
	PendingThreadsManifestOutput,
	SurfaceFile,
} from "../generated/domain/domain.g.ts";
import { Anchor } from "./anchor.ts";
import { DirectoryPath } from "./directory-path.ts";
import { NoPage, NotValid } from "./errors.ts";
import { Forward } from "./forward.ts";
import { ReviewThreads } from "./review-threads.ts";
import { Session } from "./session.ts";
import { Surface, type ValidAnchor } from "./surface.ts";
import { TargetUrl } from "./target-url.ts";

const fileA: SurfaceFile = {
	path: "src/a.ts",
	fragments: [
		{ kind: "context", lines: ["before"] },
		{
			kind: "surface",
			side: "head",
			lines: [{ idToReportViolationOn: "src/a.ts:2", text: "added" }],
		},
	],
};

it("Surface projects pages by steps and fails with NoPage out of bounds", () => {
	const surface = Surface.of([fileA]);
	const one = [Forward.create()];
	const two = [Forward.create(), Forward.create()];
	assert.deepEqual(
		[
			Effect.runSync(surface.page(one)),
			Effect.runSync(Effect.flip(surface.page(two))),
		],
		[[one, one, fileA], NoPage],
	);
});

const unwrapAnchor = (
	anchor: ValidAnchor,
): { readonly file: string; readonly line?: number } =>
	anchor.classify<{ readonly file: string; readonly line?: number }>({
		file: (f: {
			readonly format: <R>(fn: (d: { readonly file: string }) => R) => R;
		}) => f.format((d) => d),
		line: (l: {
			readonly format: <R>(
				fn: (d: { readonly file: string; readonly line: number }) => R,
			) => R;
		}) => l.format((d) => d),
	});

it("Surface verifies line/file surface anchors and rejects context lines", () => {
	const surface = Surface.of([fileA]);
	const lineA = Anchor.line({ file: "src/a.ts", line: 2 });
	const fileAnchor = Anchor.file({ file: "src/a.ts" });
	const ctxA = Anchor.line({ file: "src/a.ts", line: 1 });
	assert.deepEqual(
		[
			unwrapAnchor(Effect.runSync(surface.anchor(lineA))),
			unwrapAnchor(Effect.runSync(surface.anchor(fileAnchor))),
			Effect.runSync(Effect.flip(surface.anchor(ctxA))),
		],
		[{ file: "src/a.ts", line: 2 }, { file: "src/a.ts" }, NotValid],
	);
});

it("Surface.deliverPathsTo delivers frozen changed file paths in order", () => {
	const surface = Surface.of([fileA, { ...fileA, path: "src/b.ts" }]);
	const delivered: ChangedFilesManifestOutput[] = [];
	surface.deliverPathsTo({
		acceptPaths: (manifest: ChangedFilesManifestOutput): void => {
			delivered.push(manifest);
		},
	});

	assert.deepEqual(
		delivered.map((item) => [
			Object.isFrozen(item),
			Object.isFrozen(item.changedFiles),
			item,
		]),
		[[true, true, { changedFiles: ["src/a.ts", "src/b.ts"] }]],
	);
});

it("Surface.preparedFor binds session, changed paths, and threads into PreparedReview", () => {
	const session = Session.of(
		Effect.runSync(DirectoryPath.from("/work/s1")),
		TargetUrl.of("https://github.com/org/repo/pull/7"),
	);
	const surface = Surface.of([fileA, { ...fileA, path: "src/b.ts" }]);
	const delivered: (readonly [
		Session,
		ChangedFilesManifestOutput,
		PendingThreadsManifestOutput,
	])[] = [];
	surface.preparedFor(session, ReviewThreads.empty()).deliverTo({
		acceptPrepared: (
			actualSession: Session,
			changed: ChangedFilesManifestOutput,
			pending: PendingThreadsManifestOutput,
		): void => {
			delivered.push([actualSession, changed, pending]);
		},
	});

	assert.deepEqual(delivered, [
		[session, { changedFiles: ["src/a.ts", "src/b.ts"] }, { threads: [] }],
	]);
});
