import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import { strToU8, zipSync } from "fflate";
import { Archive } from "../../domain/archive.ts";
import { HostError } from "../../domain/errors.ts";
import { Forward } from "../../domain/forward.ts";
import type { PackagedChange } from "../../domain/packaged-change.ts";
import type { Pages } from "../../domain/pages.ts";
import { Surface } from "../../domain/surface.ts";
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

const sampleBase = zipOf({
	"same.ts": "unchanged\n",
	"src/one.ts": "line1\nline2\nline3\nline4\nline5\nline6\nold\n",
	"gone.ts": "removed\n",
});

const sampleHead = zipOf({
	".git/config": "evil",
	"same.ts": "unchanged\n",
	"src/one.ts": "line1\nline2\nline3\nline4\nline5\nline6\nnew\nadded\n",
	"two.ts": "eleven\n",
});

const expectedSurfaces: readonly object[] = [
	{
		path: "src/one.ts",
		fragments: [
			{
				kind: "context",
				lines: ["line1", "line2", "line3", "line4", "line5", "line6"],
			},
			{
				kind: "surface",
				side: "head",
				lines: [
					{ idToReportViolationOn: "src/one.ts:7", text: "new" },
					{ idToReportViolationOn: "src/one.ts:8", text: "added" },
				],
			},
		],
	},
	{
		path: "two.ts",
		fragments: [
			{
				kind: "surface",
				side: "head",
				lines: [{ idToReportViolationOn: "two.ts:1", text: "eleven" }],
			},
		],
	},
];

const stepsOf = (count: number): readonly Forward[] =>
	Array.from({ length: count }, () => Forward.create());

const allSurfacesFrom = (pages: Pages): Promise<readonly Surface[]> =>
	Effect.runPromise(
		pages
			.total()
			.pipe(
				Effect.flatMap((total) =>
					Effect.all(total.map((_, index) => pages.at(stepsOf(index + 1)))),
				),
			),
	);

it("unpacks head files, strips .git, and emits whole-file surface and context fragments", async () => {
	const parent = emptyWorkdir();
	await Effect.runPromise(
		diskChangeUnpacker.unpack(packagedOf(sampleBase, sampleHead), parent),
	);
	const [entry] = readdirSync(parent);
	assert.ok(entry !== undefined);
	const sessionDir = join(parent, entry);
	const repoDir = join(sessionDir, "repo");
	const surfaces = await allSurfacesFrom(pagesIn(sessionDir));
	const [firstSurface] = surfaces;
	assert.ok(firstSurface !== undefined);

	assert.deepEqual(
		[
			surfaces.map(Surface.shapeOf),
			firstSurface.covers({ file: "src/one.ts", line: 7 }),
			firstSurface.covers({ file: "src/one.ts", line: 1 }),
			firstSurface.covers({ file: "src/one.ts" }),
			firstSurface.covers({ file: "same.ts" }),
			readFileSync(join(repoDir, "two.ts"), "utf8"),
			existsSync(join(repoDir, ".git")),
		],
		[expectedSurfaces, true, false, true, false, "eleven\n", false],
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
