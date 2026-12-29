import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import { strToU8, zipSync } from "fflate";
import { x } from "tinyexec";
import { Anchor } from "../domain/anchor.ts";
import { Archive } from "../domain/archive.ts";
import { DirectoryPath } from "../domain/directory-path.ts";
import { HostError, NotValid } from "../domain/errors.ts";
import { Forward } from "../domain/forward.ts";
import { PackagedChange } from "../domain/packaged-change.ts";
import { Session } from "../domain/session.ts";
import type {
	Surface,
	ValidAnchor,
	ValidFileAnchor,
	ValidLineAnchor,
} from "../domain/surface.ts";
import { TargetUrl } from "../domain/target-url.ts";
import type {
	FileAnchor,
	LineAnchor,
	SurfaceFile,
} from "../generated/domain/domain.g.ts";
import { surfaceStore } from "./surface-store.ts";

const EXPECTED_PAGES = 3;

const EXPECTED_FILE_A: SurfaceFile = {
	path: "src/a.ts",
	fragments: [
		{ kind: "context", lines: ["const x = 1;"] },
		{
			kind: "surface",
			side: "head",
			lines: [{ idToReportViolationOn: "src/a.ts:2", text: "const y = 99;" }],
		},
	],
};

const EXPECTED_FILE_B: SurfaceFile = {
	path: "src/b.ts",
	fragments: [
		{ kind: "context", lines: ["top 1", "top 2"] },
		{
			kind: "surface",
			side: "head",
			lines: [
				{ idToReportViolationOn: "src/b.ts:3", text: "new 3" },
				{ idToReportViolationOn: "src/b.ts:4", text: "new 4" },
			],
		},
		{ kind: "context", lines: ["keep 4"] },
	],
};

const makeSession = (): Session => {
	const raw = mkdtempSync(join(tmpdir(), "surface-store-"));
	return Session.of(
		Effect.runSync(DirectoryPath.from(raw)),
		TargetUrl.of("https://github.com/org/repo/pull/2"),
	);
};

const makeBaseArchive = (): Archive =>
	Archive.of(
		zipSync({
			"src/": new Uint8Array(0),
			".": new Uint8Array(0),
			".git/HEAD": strToU8("ref: refs/heads/bogus\n"),
			"./.git/HEAD": strToU8("corrupt\n"),
			"src/a.ts": strToU8("const x = 1;\nconst y = 2;\n"),
			"src/b.ts": strToU8("top 1\ntop 2\nold 3\nkeep 4"),
			"src/same.ts": strToU8("export const z = 3;\n"),
			"src/shrunk.ts": strToU8("keep\nremove\n"),
			"src/removed.ts": strToU8("line1\n"),
		}),
	);

const makeHeadArchive = (): Archive =>
	Archive.of(
		zipSync({
			"src/": new Uint8Array(0),
			"./.git/HEAD": strToU8("corrupt\n"),
			"src/../.git/hooks/pre-commit": strToU8("#!/bin/sh\nexit 1\n"),
			"src/a.ts": strToU8("const x = 1;\nconst y = 99;\n"),
			"src/b.ts": strToU8("top 1\ntop 2\nnew 3\nnew 4\nkeep 4"),
			"src/same.ts": strToU8("export const z = 3;\n"),
			"src/shrunk.ts": strToU8("keep\n"),
			"src/new.ts": strToU8("export const added = true;\n"),
		}),
	);

const writeAndReadSurface = async (): Promise<Surface> => {
	const s = makeSession();
	const change = PackagedChange.of(
		s.targetUrl(),
		makeBaseArchive(),
		makeHeadArchive(),
	);
	await Effect.runPromise(surfaceStore.write(s, change));
	return Effect.runPromise(surfaceStore.read(s));
};

const unwrapAnchor = (anchor: ValidAnchor): FileAnchor | LineAnchor =>
	anchor.classify<FileAnchor | LineAnchor>({
		file: (fa: ReturnType<typeof ValidFileAnchor.of>): FileAnchor =>
			fa.format((d: FileAnchor): FileAnchor => d),
		line: (la: ReturnType<typeof ValidLineAnchor.of>): LineAnchor =>
			la.format((d: LineAnchor): LineAnchor => d),
	});

const gitStdout = async (
	repoRoot: string,
	args: readonly string[],
): Promise<string> =>
	(await x("git", ["-C", repoRoot, ...args], { throwOnError: true })).stdout;

it("surfaceStore.write initializes repo and strips normalized .git entries", async () => {
	const s = makeSession();
	const change = PackagedChange.of(
		s.targetUrl(),
		makeBaseArchive(),
		makeHeadArchive(),
	);
	await Effect.runPromise(surfaceStore.write(s, change));
	const sessionRaw = s.directory().format((raw: string): string => raw);
	const repoRoot = join(sessionRaw, "repo");
	const headRef = await gitStdout(repoRoot, ["branch", "--show-current"]);
	const baseFile = await gitStdout(repoRoot, ["show", "base:src/removed.ts"]);
	const headFile = await gitStdout(repoRoot, ["show", "head:src/a.ts"]);
	const hookExists = existsSync(join(repoRoot, ".git/hooks/pre-commit"));
	assert.deepEqual(
		[readdirSync(sessionRaw), headRef.trim(), baseFile, headFile, hookExists],
		[["repo"], "head", "line1\n", "const x = 1;\nconst y = 99;\n", false],
	);
});

it("surfaceStore.read returns whole-file fragments for modified and new files", async () => {
	const surface = await writeAndReadSurface();
	const step = Forward.create();
	const [, total, first] = Effect.runSync(surface.page([step]));
	const [, , third] = Effect.runSync(surface.page([step, step, step]));
	const newLine = {
		idToReportViolationOn: "src/new.ts:1",
		text: "export const added = true;",
	};
	assert.deepEqual([total.length, first], [EXPECTED_PAGES, EXPECTED_FILE_A]);
	assert.deepEqual(third, {
		path: "src/new.ts",
		fragments: [{ kind: "surface", side: "head", lines: [newLine] }],
	});
});

it("surfaceStore.read interleaves multi-line fragments and checks anchors", async () => {
	const surface = await writeAndReadSurface();
	const step = Forward.create();
	const [, , second] = Effect.runSync(surface.page([step, step]));
	const validLine = await Effect.runPromise(
		surface.anchor(Anchor.line({ file: "src/a.ts", line: 2 })),
	);
	const contextErr = await Effect.runPromise(
		Effect.flip(surface.anchor(Anchor.line({ file: "src/a.ts", line: 1 }))),
	);
	assert.deepEqual(
		[unwrapAnchor(validLine), contextErr.match, second],
		[{ file: "src/a.ts", line: 2 }, NotValid.match, EXPECTED_FILE_B],
	);
});

it("surfaceStore fails with NotValid on missing session and HostError on bad zip", async () => {
	const s = makeSession();
	rmSync(
		s.directory().format((r: string): string => r),
		{ recursive: true, force: true },
	);
	const readErr = await Effect.runPromise(Effect.flip(surfaceStore.read(s)));
	const bad = Archive.of(strToU8("not-a-zip"));
	const corrupt = PackagedChange.of(s.targetUrl(), bad, bad);
	const slip = PackagedChange.of(
		s.targetUrl(),
		Archive.of(zipSync({ "../evil.ts": strToU8("bad\n") })),
		Archive.of(zipSync({ "src/ok.ts": strToU8("ok\n") })),
	);
	const corruptErr = await Effect.runPromise(
		Effect.flip(surfaceStore.write(makeSession(), corrupt)),
	);
	const slipErr = await Effect.runPromise(
		Effect.flip(surfaceStore.write(makeSession(), slip)),
	);
	assert.deepEqual(
		[readErr.match, corruptErr.match, slipErr.match],
		[NotValid.match, HostError.match, HostError.match],
	);
});
