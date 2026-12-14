import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import { strToU8, zipSync } from "fflate";
import type { Anchor } from "../../domain/anchor.ts";
import { Archive } from "../../domain/archive.ts";
import { HostError } from "../../domain/errors.ts";
import { Forward } from "../../domain/forward.ts";
import type { PackagedChange } from "../../domain/packaged-change.ts";
import type { Page } from "../../domain/page.ts";
import type { Pages } from "../../domain/pages.ts";
import type { SurfaceHunk } from "../../domain/surface-hunk.ts";
import type { SurfaceLine } from "../../domain/surface-line.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { diskChangeUnpacker } from "./change-unpacker.ts";
import { pagesIn } from "./diff-pages.ts";

const emptyWorkdir = (): string =>
	mkdtempSync(join(tmpdir(), "unit-unpacker-"));

const zipOf = (files: Record<string, string>): Archive =>
	Archive.of(
		zipSync(
			Object.fromEntries(
				Object.entries(files).map(([name, text]) => [name, strToU8(text)]),
			),
		),
	);

const packagedOf = (base: Archive, head: Archive): PackagedChange => ({
	readArchives: (): Effect.Effect<readonly [TargetUrl, Archive, Archive]> =>
		Effect.succeed([
			TargetUrl.of("/repos/change.git@main..feature"),
			base,
			head,
		]),
});

const serializeLine = (line: SurfaceLine): object =>
	line.fold<object>({
		added: (anchor: Anchor, text: string) => ({
			kind: "added",
			anchor: anchor.location(),
			text,
		}),
		removed: (anchor: Anchor, text: string) => ({
			kind: "removed",
			anchor: anchor.location(),
			text,
		}),
		context: (baseAnchor: Anchor, headAnchor: Anchor, text: string) => ({
			kind: "context",
			baseAnchor: baseAnchor.location(),
			headAnchor: headAnchor.location(),
			text,
		}),
	});

const serializeHunk = (hunk: SurfaceHunk): readonly object[] =>
	hunk.lines().map(serializeLine);

const pageSummaries = (found: readonly Page[]): readonly object[] =>
	found.map((page: Page) => ({
		path: page.path(),
		hunks: page.hunks().map(serializeHunk),
	}));

const sampleBase = zipOf({
	"same.ts": "unchanged\n",
	"src/one.ts": "first\nold\n",
	"gone.ts": "removed\n",
});
const sampleHead = zipOf({
	".git/config": "evil",
	"same.ts": "unchanged\n",
	"src/one.ts": "first\nnew\nadded\n",
	"two.ts": "eleven\n",
});
const expectedPages: readonly object[] = [
	{
		path: "gone.ts",
		hunks: [[{ kind: "removed", anchor: "gone.ts:1", text: "removed" }]],
	},
	{
		path: "src/one.ts",
		hunks: [
			[
				{
					kind: "context",
					baseAnchor: "src/one.ts:1",
					headAnchor: "src/one.ts:1",
					text: "first",
				},
				{ kind: "removed", anchor: "src/one.ts:2", text: "old" },
				{ kind: "added", anchor: "src/one.ts:2", text: "new" },
				{ kind: "added", anchor: "src/one.ts:3", text: "added" },
			],
		],
	},
	{
		path: "two.ts",
		hunks: [[{ kind: "added", anchor: "two.ts:1", text: "eleven" }]],
	},
];

const stepsOf = (count: number): readonly Forward[] =>
	Array.from({ length: count }, () => Forward.create());

const allPagesFrom = (pages: Pages): Promise<readonly Page[]> =>
	Effect.runPromise(
		pages
			.total()
			.pipe(
				Effect.flatMap((total) =>
					Effect.all(total.map((_, index) => pages.at(stepsOf(index + 1)))),
				),
			),
	);

it("unpacks head files to repo, strips .git, and diffs base vs head lazily on demand", async () => {
	const parent = emptyWorkdir();
	await Effect.runPromise(
		diskChangeUnpacker.unpack(packagedOf(sampleBase, sampleHead), parent),
	);
	const [entry] = readdirSync(parent);
	assert.ok(entry !== undefined);
	const sessionDir = join(parent, entry);
	const repoDir = join(sessionDir, "repo");
	const recalculated = pageSummaries(await allPagesFrom(pagesIn(sessionDir)));

	assert.deepEqual(
		[
			recalculated,
			readFileSync(join(repoDir, "two.ts"), "utf8"),
			existsSync(join(repoDir, ".git")),
		],
		[expectedPages, "eleven\n", false],
	);
});

it("rejects zip entries attempting path traversal (Zip Slip)", async () => {
	const evil = zipOf({ "../escape.txt": "pwned" });
	const failed = await Effect.runPromise(
		Effect.flip(
			diskChangeUnpacker.unpack(packagedOf(zipOf({}), evil), emptyWorkdir()),
		),
	);

	assert.equal(failed, HostError);
});

it("unpack persists targetUrl and pending posting state and updates on saveReview", async () => {
	const [, validated] = await Effect.runPromise(
		diskChangeUnpacker.unpack(
			packagedOf(sampleBase, sampleHead),
			emptyWorkdir(),
		),
	);
	const [initialUrl, initialPosting] = await Effect.runPromise(
		validated.review(),
	);
	await Effect.runPromise(validated.saveReview(initialUrl, "posted"));
	const [updatedUrl, updatedPosting] = await Effect.runPromise(
		validated.review(),
	);

	assert.deepEqual(
		[
			initialUrl.address(),
			initialPosting,
			updatedUrl.address(),
			updatedPosting,
		],
		[
			"/repos/change.git@main..feature",
			"pending",
			"/repos/change.git@main..feature",
			"posted",
		],
	);
});
