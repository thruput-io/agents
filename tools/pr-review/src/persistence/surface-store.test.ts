import assert from "node:assert/strict";
import fs from "node:fs";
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
interface LineItem {
	readonly idToReportViolationOn: string;
	readonly text: string;
}
const rawDir = (session: Session): string =>
	session.directory().format((raw: string): string => raw);
const lineOf = (id: string, text: string): LineItem => ({
	idToReportViolationOn: id,
	text,
});
const makeSession = (): Session => {
	const dir = fs.mkdtempSync(join(tmpdir(), "surface-"));
	const url = TargetUrl.of("https://github.com/org/repo/pull/2");
	return Session.of(Effect.runSync(DirectoryPath.from(dir)), url);
};

const makeSampleChange = (url: TargetUrl): PackagedChange => {
	const base = Archive.of(
		zipSync({
			"src/": new Uint8Array(0),
			".": new Uint8Array(0),
			".git/HEAD": strToU8("ref: refs/heads/bogus\n"),
			"./.git/HEAD": strToU8("corrupt\n"),
			"src/a.ts": strToU8("old 0;\nconst x = 1;\nconst y = 2;\n"),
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
			"src/a.ts": strToU8("new 0;\nconst x = 1;\nconst y = 99;\n"),
			"src/b.ts": strToU8("top 1\ntop 2\nnew 3\nnew 4\nkeep 4"),
			"src/same.ts": strToU8("export const z = 3;\n"),
			"src/shrunk.ts": strToU8("keep 1\nkeep 2\n"),
			"src/new.ts": strToU8("const added = 1;\r\n\r\nconst end = 2;\r\n"),
		}),
	);
	return PackagedChange.of(url, base, head);
};

const writeSample = (s: Session): Promise<Session> =>
	Effect.runPromise(surfaceStore.write(s, makeSampleChange(s.targetUrl())));
const writeAndReadSurface = async (): Promise<Surface> => {
	const s = makeSession();
	await writeSample(s);
	return Effect.runPromise(surfaceStore.read(s));
};
const unwrapAnchor = (anchor: ValidAnchor): FileAnchor | LineAnchor =>
	anchor.classify<FileAnchor | LineAnchor>({
		file: (fa: ReturnType<typeof ValidFileAnchor.of>): FileAnchor =>
			fa.format((d: FileAnchor): FileAnchor => d),
		line: (la: ReturnType<typeof ValidLineAnchor.of>): LineAnchor =>
			la.format((d: LineAnchor): LineAnchor => d),
	});
const blobAt = async (dir: string, oid: string, f: string): Promise<string> =>
	strFromU8((await git.readBlob({ fs, dir, oid, filepath: f })).blob);
const inspectRepo = async (dir: string): Promise<readonly string[]> => {
	const branches = await git.listBranches({ fs, dir });
	const current = String(await git.currentBranch({ fs, dir }));
	const baseOid = await git.resolveRef({ fs, dir, ref: "refs/heads/base" });
	const headOid = await git.resolveRef({ fs, dir, ref: "refs/heads/head" });
	const { parent } = (await git.readCommit({ fs, dir, oid: headOid })).commit;
	const baseText = await blobAt(dir, baseOid, "src/removed.ts");
	const headText = await blobAt(dir, headOid, "src/a.ts");
	return [...branches, current, ...parent, baseText, headText];
};
const failWrite = (s: Session, c: PackagedChange): Promise<HostError> =>
	Effect.runPromise(Effect.flip(surfaceStore.write(s, c)));

it("surfaceStore.write initializes repo and strips normalized .git entries", async () => {
	const s = makeSession();
	await writeSample(s);
	const sessionRaw = rawDir(s);
	const dir = join(sessionRaw, "repo");
	const baseOid = await git.resolveRef({ fs, dir, ref: "refs/heads/base" });
	const present = [
		fs.existsSync(join(dir, "src/removed.ts")),
		fs.existsSync(join(dir, ".git/hooks/pre-commit")),
	];
	const expected = [
		"base",
		"head",
		"head",
		baseOid,
		"line1\n",
		"new 0;\nconst x = 1;\nconst y = 99;\n",
	];
	const expectedEntries = ["context.yaml", "repo", "threads.yaml"];
	assert.deepEqual(
		[fs.readdirSync(sessionRaw).sort(), present],
		[expectedEntries, [false, false]],
	);
	assert.deepEqual(await inspectRepo(dir), expected);
});

it("surfaceStore.read returns whole-file fragments for modified and new files", async () => {
	const surface = await writeAndReadSurface();
	const step = Forward.create();
	const [, total, first] = Effect.runSync(surface.page([step]));
	const [, , third] = Effect.runSync(surface.page([step, step, step]));
	const newLines = [
		lineOf("src/new.ts:1", "const added = 1;"),
		lineOf("src/new.ts:2", ""),
		lineOf("src/new.ts:3", "const end = 2;"),
	];
	const a3 = lineOf("src/a.ts:3", "const y = 99;");
	const fragsA = [
		{ kind: "surface", side: "head", lines: [lineOf("src/a.ts:1", "new 0;")] },
		{ kind: "context", lines: ["const x = 1;"] },
		{ kind: "surface", side: "head", lines: [a3] },
	];
	const fragsNew = [{ kind: "surface", side: "head", lines: newLines }];
	assert.equal(total.length, EXPECTED_PAGES);
	assert.deepEqual(
		[first.path, first.fragments, third.path, third.fragments],
		["src/a.ts", fragsA, "src/new.ts", fragsNew],
	);
});

it("surfaceStore.read interleaves multi-line fragments and checks anchors", async () => {
	const surface = await writeAndReadSurface();
	const step = Forward.create();
	const [, , second] = Effect.runSync(surface.page([step, step]));
	const valid = await Effect.runPromise(
		surface.anchor(Anchor.line({ file: "src/a.ts", line: 3 })),
	);
	const ctxErr = await Effect.runPromise(
		Effect.flip(surface.anchor(Anchor.line({ file: "src/a.ts", line: 2 }))),
	);
	const bLines = [lineOf("src/b.ts:3", "new 3"), lineOf("src/b.ts:4", "new 4")];
	assert.deepEqual(
		[unwrapAnchor(valid), ctxErr.match],
		[{ file: "src/a.ts", line: 3 }, NotValid.match],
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

it("surfaceStore fails on missing session, corrupt or escaping zip, and blocked repo", async () => {
	const missing = makeSession();
	fs.rmSync(rawDir(missing), { recursive: true, force: true });
	const blocked = makeSession();
	fs.writeFileSync(join(rawDir(blocked), "repo"), "blocker");
	const bad = Archive.of(strToU8("not-a-zip"));
	const slipSession = makeSession();
	const slip = PackagedChange.of(
		slipSession.targetUrl(),
		Archive.of(zipSync({ "../evil.ts": strToU8("bad\n") })),
		Archive.of(zipSync({ "src/ok.ts": strToU8("ok\n") })),
	);
	const [e0, e1, e2, e3] = await Promise.all([
		Effect.runPromise(Effect.flip(surfaceStore.read(missing))),
		failWrite(makeSession(), PackagedChange.of(missing.targetUrl(), bad, bad)),
		failWrite(slipSession, slip),
		failWrite(blocked, makeSampleChange(blocked.targetUrl())),
	]);
	const escaped = fs.existsSync(join(rawDir(slipSession), "evil.ts"));
	assert.deepEqual(
		[e0.match, e1.match, e2.match, e3.match, escaped],
		[NotValid.match, HostError.match, HostError.match, HostError.match, false],
	);
});
