import assert from "node:assert/strict";
import fs, { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import { strFromU8, strToU8, zipSync } from "fflate";
import git from "isomorphic-git";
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
import type { FileAnchor, LineAnchor } from "../generated/domain/domain.g.ts";
import { surfaceStore } from "./surface-store.ts";

const EXPECTED_PAGES = 3;

const makeSession = (): Session =>
	Session.of(
		Effect.runSync(DirectoryPath.from(mkdtempSync(join(tmpdir(), "surface-")))),
		TargetUrl.of("https://github.com/org/repo/pull/2"),
	);

const makeSampleChange = (url: TargetUrl): PackagedChange => {
	const base = Archive.of(
		zipSync({
			"src/": new Uint8Array(0),
			".": new Uint8Array(0),
			".git/HEAD": strToU8("ref: refs/heads/bogus\n"),
			"./.git/HEAD": strToU8("corrupt\n"),
			"src/a.ts": strToU8("const x = 1;\nconst y = 2;\n"),
			"src/b.ts": strToU8("top 1\ntop 2\nold 3\nkeep 4"),
			"src/same.ts": strToU8("export const z = 3;\n"),
			"src/shrunk.ts": strToU8("keep 1\nremove\nkeep 2\n"),
			"src/removed.ts": strToU8("line1\n"),
		}),
	);
	const head = Archive.of(
		zipSync({
			"src/": new Uint8Array(0),
			"./.git/HEAD": strToU8("corrupt\n"),
			"src/../.git/hooks/pre-commit": strToU8("#!/bin/sh\nexit 1\n"),
			"src/a.ts": strToU8("const x = 1;\nconst y = 99;\n"),
			"src/b.ts": strToU8("top 1\ntop 2\nnew 3\nnew 4\nkeep 4"),
			"src/same.ts": strToU8("export const z = 3;\n"),
			"src/shrunk.ts": strToU8("keep 1\nkeep 2\n"),
			"src/new.ts": strToU8("export const added = true;\n"),
		}),
	);
	return PackagedChange.of(url, base, head);
};

const writeAndReadSurface = async (): Promise<Surface> => {
	const s = makeSession();
	await Effect.runPromise(
		surfaceStore.write(s, makeSampleChange(s.targetUrl())),
	);
	return Effect.runPromise(surfaceStore.read(s));
};

const unwrapAnchor = (anchor: ValidAnchor): FileAnchor | LineAnchor =>
	anchor.classify<FileAnchor | LineAnchor>({
		file: (fa: ReturnType<typeof ValidFileAnchor.of>): FileAnchor =>
			fa.format((d: FileAnchor): FileAnchor => d),
		line: (la: ReturnType<typeof ValidLineAnchor.of>): LineAnchor =>
			la.format((d: LineAnchor): LineAnchor => d),
	});

const blobAt = async (
	dir: string,
	oid: string,
	filepath: string,
): Promise<string> =>
	strFromU8((await git.readBlob({ fs, dir, oid, filepath })).blob);

const inspectRepo = async (
	dir: string,
): Promise<readonly [string[], string, string[], string, string]> => {
	const branches = await git.listBranches({ fs, dir });
	const current = String(await git.currentBranch({ fs, dir }));
	const baseOid = await git.resolveRef({ fs, dir, ref: "refs/heads/base" });
	const headOid = await git.resolveRef({ fs, dir, ref: "refs/heads/head" });
	const headCommit = await git.readCommit({ fs, dir, oid: headOid });
	const baseText = await blobAt(dir, baseOid, "src/removed.ts");
	const headText = await blobAt(dir, headOid, "src/a.ts");
	return [branches, current, headCommit.commit.parent, baseText, headText];
};

it("surfaceStore.write initializes repo and strips normalized .git entries", async () => {
	const s = makeSession();
	await Effect.runPromise(
		surfaceStore.write(s, makeSampleChange(s.targetUrl())),
	);
	const sessionRaw = s.directory().format((raw: string): string => raw);
	const dir = join(sessionRaw, "repo");
	const baseOid = await git.resolveRef({ fs, dir, ref: "refs/heads/base" });
	const flags = [
		!existsSync(join(dir, "src/removed.ts")),
		!existsSync(join(dir, ".git/hooks/pre-commit")),
	];
	assert.deepEqual([readdirSync(sessionRaw), flags], [["repo"], [true, true]]);
	assert.deepEqual(await inspectRepo(dir), [
		["base", "head"],
		"head",
		[baseOid],
		"line1\n",
		"const x = 1;\nconst y = 99;\n",
	]);
});

it("surfaceStore.read returns whole-file fragments for modified and new files", async () => {
	const surface = await writeAndReadSurface();
	const step = Forward.create();
	const [, total, first] = Effect.runSync(surface.page([step]));
	const [, , third] = Effect.runSync(surface.page([step, step, step]));
	const lineA = { idToReportViolationOn: "src/a.ts:2", text: "const y = 99;" };
	const lineNew = {
		idToReportViolationOn: "src/new.ts:1",
		text: "export const added = true;",
	};
	assert.equal(total.length, EXPECTED_PAGES);
	assert.deepEqual(first, {
		path: "src/a.ts",
		fragments: [
			{ kind: "context", lines: ["const x = 1;"] },
			{ kind: "surface", side: "head", lines: [lineA] },
		],
	});
	assert.deepEqual(third, {
		path: "src/new.ts",
		fragments: [{ kind: "surface", side: "head", lines: [lineNew] }],
	});
});

it("surfaceStore.read interleaves multi-line fragments and checks anchors", async () => {
	const surface = await writeAndReadSurface();
	const step = Forward.create();
	const [, , second] = Effect.runSync(surface.page([step, step]));
	const valid = await Effect.runPromise(
		surface.anchor(Anchor.line({ file: "src/a.ts", line: 2 })),
	);
	const ctxErr = await Effect.runPromise(
		Effect.flip(surface.anchor(Anchor.line({ file: "src/a.ts", line: 1 }))),
	);
	const bLines = [
		{ idToReportViolationOn: "src/b.ts:3", text: "new 3" },
		{ idToReportViolationOn: "src/b.ts:4", text: "new 4" },
	];
	assert.deepEqual(
		[unwrapAnchor(valid), ctxErr.match],
		[{ file: "src/a.ts", line: 2 }, NotValid.match],
	);
	assert.deepEqual(second, {
		path: "src/b.ts",
		fragments: [
			{ kind: "context", lines: ["top 1", "top 2"] },
			{ kind: "surface", side: "head", lines: bLines },
			{ kind: "context", lines: ["keep 4"] },
		],
	});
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
	const e1 = await Effect.runPromise(
		Effect.flip(surfaceStore.write(makeSession(), corrupt)),
	);
	const e2 = await Effect.runPromise(
		Effect.flip(surfaceStore.write(makeSession(), slip)),
	);
	assert.deepEqual(
		[readErr.match, e1.match, e2.match],
		[NotValid.match, HostError.match, HostError.match],
	);
});
