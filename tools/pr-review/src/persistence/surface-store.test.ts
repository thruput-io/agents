import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import { strToU8, zipSync } from "fflate";
import { Anchor } from "../domain/anchor.ts";
import { Archive } from "../domain/archive.ts";
import { DirectoryPath } from "../domain/directory-path.ts";
import { HostError, NotValid } from "../domain/errors.ts";
import { Forward } from "../domain/forward.ts";
import { PackagedChange } from "../domain/packaged-change.ts";
import { Session } from "../domain/session.ts";
import { TargetUrl } from "../domain/target-url.ts";
import { surfaceStore } from "./surface-store.ts";

const makeSession = (): Session => {
	const raw = mkdtempSync(join(tmpdir(), "surface-store-"));
	return Session.of(
		Effect.runSync(DirectoryPath.from(raw)),
		TargetUrl.of("https://github.com/org/repo/pull/2"),
	);
};

const EXPECTED_A_FRAGMENTS = [
	{ kind: "context", lines: ["const x = 1;"] },
	{
		kind: "surface",
		side: "head",
		lines: [{ idToReportViolationOn: "src/a.ts:2", text: "const y = 99;" }],
	},
];

const BASE_ZIP = zipSync({
	"src/a.ts": strToU8("const x = 1;\nconst y = 2;\n"),
	"src/same.ts": strToU8("export const z = 3;\n"),
	"src/removed.ts": strToU8("line1\n"),
});

const HEAD_ZIP = zipSync({
	"src/a.ts": strToU8("const x = 1;\nconst y = 99;\n"),
	"src/same.ts": strToU8("export const z = 3;\n"),
	"src/new.ts": strToU8("export const added = true;\n"),
	".git/HEAD": strToU8("ref: refs/heads/main\n"),
});

it("surfaceStore writes base and head archives and reads diffed Surface pages", async () => {
	const session = makeSession();
	const change = PackagedChange.of(
		session.targetUrl(),
		Archive.of(BASE_ZIP),
		Archive.of(HEAD_ZIP),
	);
	await Effect.runPromise(surfaceStore.write(session, change));
	const surface = await Effect.runPromise(surfaceStore.read(session));
	const [, total, firstFile] = Effect.runSync(surface.page([Forward.create()]));
	const anchored = await Effect.runPromise(
		surface.anchor(Anchor.line({ file: "src/a.ts", line: 2 })),
	);
	const rejected = await Effect.runPromise(
		Effect.flip(surface.anchor(Anchor.line({ file: "src/a.ts", line: 1 }))),
	);
	assert.deepEqual(
		[
			total.length,
			firstFile.path,
			firstFile.fragments,
			anchored !== undefined,
			rejected.match === NotValid.match,
		],
		[2, "src/a.ts", EXPECTED_A_FRAGMENTS, true, true],
	);
});

it("surfaceStore fails with NotValid on missing session and HostError on corrupt zip", async () => {
	const session = makeSession();
	rmSync(
		session.directory().format((raw: string): string => raw),
		{
			recursive: true,
			force: true,
		},
	);
	const readErr = await Effect.runPromise(
		Effect.flip(surfaceStore.read(session)),
	);
	const badChange = PackagedChange.of(
		session.targetUrl(),
		Archive.of(strToU8("not-a-zip")),
		Archive.of(strToU8("not-a-zip")),
	);
	const writeErr = await Effect.runPromise(
		Effect.flip(surfaceStore.write(makeSession(), badChange)),
	);
	assert.deepEqual(
		[readErr.match === NotValid.match, writeErr.match === HostError.match],
		[true, true],
	);
});
