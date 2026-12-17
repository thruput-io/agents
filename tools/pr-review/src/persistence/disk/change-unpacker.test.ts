import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import { strToU8, zipSync } from "fflate";
import { Anchor } from "../../domain/anchor.ts";
import { Archive } from "../../domain/archive.ts";
import { DirectoryPath } from "../../domain/directory-path.ts";
import { HostError, NotValid } from "../../domain/errors.ts";
import { Forward } from "../../domain/forward.ts";
import { PackagedChange } from "../../domain/packaged-change.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { VerdictState } from "../../domain/verdict.ts";
import { WritableDir } from "../../domain/writable-dir.ts";
import { unpackChange } from "./change-unpacker.ts";
import { readDiffSurface } from "./diff-pages.ts";

const emptyWorkdir = (): WritableDir =>
	WritableDir.verified(
		Effect.runSync(
			DirectoryPath.from(mkdtempSync(join(tmpdir(), "unit-unpacker-"))),
		),
	);

const zipOf = (files: Record<string, string>): Uint8Array =>
	zipSync(
		Object.fromEntries(
			Object.entries(files).map(([name, text]) => [name, strToU8(text)]),
		),
	);

const packagedOf = (base: Uint8Array, head: Uint8Array): PackagedChange =>
	PackagedChange.of(
		TargetUrl.of("/repos/change.git@main..feature"),
		Archive.of(base),
		Archive.of(head),
	);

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

it("unpacks head files, strips .git, and emits whole-file surface and context fragments", async () => {
	const parent = emptyWorkdir();
	await Effect.runPromise(
		unpackChange(packagedOf(sampleBase, sampleHead), parent),
	);
	const sessionDir = parent.path();
	const repoDir = sessionDir.child("repo").format((raw) => raw);
	const surface = await Effect.runPromise(readDiffSurface(sessionDir));
	const [, , first] = Effect.runSync(surface.page([Forward.create()]));
	const [, , second] = Effect.runSync(
		surface.page([Forward.create(), Forward.create()]),
	);

	assert.deepEqual(
		[
			[first, second],
			readFileSync(join(repoDir, "two.ts"), "utf8"),
			existsSync(join(repoDir, ".git")),
		],
		[expectedSurfaces, "eleven\n", false],
	);
});

it("readDiffSurface verifies surface lines and rejects context lines", async () => {
	const sessionDir = await Effect.runPromise(
		unpackChange(packagedOf(sampleBase, sampleHead), emptyWorkdir()),
	);
	const surface = await Effect.runPromise(readDiffSurface(sessionDir));
	const onSurface = Effect.runSync(
		surface.verify(
			VerdictState.violation(
				{
					ruleId: "R1",
					type: "violation",
					description: "added line",
					anchor: { file: "src/one.ts", line: 7 },
				},
				Anchor.line({ file: "src/one.ts", line: 7 }),
			),
		),
	);
	const onContext = Effect.runSync(
		Effect.flip(
			surface.verify(
				VerdictState.violation(
					{
						ruleId: "R1",
						type: "violation",
						description: "context line",
						anchor: { file: "src/one.ts", line: 1 },
					},
					Anchor.line({ file: "src/one.ts", line: 1 }),
				),
			),
		),
	);
	assert.deepEqual([onSurface.type, onContext], ["violation", NotValid]);
});

it("unpackChange rejects Zip Slip entries", async () => {
	const zipSlip = await Effect.runPromise(
		Effect.flip(
			unpackChange(
				packagedOf(zipOf({}), zipOf({ "../escape.txt": "pwned" })),
				emptyWorkdir(),
			),
		),
	);
	assert.deepEqual(
		zipSlip,
		HostError.fromCause(new Error("invalid or unsafe archive entries")),
	);
});
