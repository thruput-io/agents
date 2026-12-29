import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import { strToU8, zipSync } from "fflate";
import { Archive } from "../domain/archive.ts";
import { ContextSelection } from "../domain/context-selection.ts";
import { DirectoryPath } from "../domain/directory-path.ts";
import type { FullContext } from "../domain/full-context.ts";
import { PackagedChange } from "../domain/packaged-change.ts";
import { Session } from "../domain/session.ts";
import { TargetUrl } from "../domain/target-url.ts";
import type { FullContextManifestOutput } from "../generated/domain/domain.g.ts";
import { contextStore } from "./context-store.ts";
import { SessionCheckout } from "./session-checkout.ts";
import { sessionStores } from "./session-stores.ts";
import { surfaceStore } from "./surface-store.ts";

const url = TargetUrl.of("https://github.com/org/repo/pull/9");

const zipArchive = (files: Readonly<Record<string, string>>): Archive =>
	Archive.of(
		zipSync(
			Object.fromEntries(
				Object.entries(files).map(([name, content]) => [
					name,
					strToU8(content),
				]),
			),
		),
	);

const manifestsOf = (
	context: FullContext,
): readonly FullContextManifestOutput[] => {
	const out: FullContextManifestOutput[] = [];
	context.deliverTo({
		acceptManifest: (manifest: FullContextManifestOutput): void => {
			out.push(manifest);
		},
	});
	return out;
};

const preparedSession = async (
	headFiles: Readonly<Record<string, string>>,
): Promise<Session> => {
	const root = await mkdtemp(join(tmpdir(), "context-store-"));
	const session = Session.of(Effect.runSync(DirectoryPath.from(root)), url);
	const change = PackagedChange.of(url, zipArchive({}), zipArchive(headFiles));
	return Effect.runPromise(surfaceStore.write(session, change));
};

it("read returns empty files immediately after session checkout initialization", async () => {
	const session = await preparedSession({
		"src/a.ts": "export const a = 1;\n",
	});
	const actual = await Effect.runPromise(
		SessionCheckout.forSession(session).readContext(),
	);

	assert.deepEqual(
		[sessionStores.contexts === contextStore, manifestsOf(actual)],
		[true, [{ files: [] }]],
	);
});

it("write persists selected head files and read returns their lines", async () => {
	const session = await preparedSession({
		"src/caller.ts": "import { a } from './a.ts';\r\n\r\nexport const b = a;\n",
		"src/empty.ts": "",
	});
	const selection = ContextSelection.of({
		paths: ["src/caller.ts", "src/empty.ts"],
	});
	const written = await Effect.runPromise(
		SessionCheckout.forSession(session).writeContext(selection),
	);
	const reread = await Effect.runPromise(contextStore.read(session));
	const expected = [
		{
			files: [
				{
					path: "src/caller.ts",
					lines: ["import { a } from './a.ts';", "", "export const b = a;"],
				},
				{ path: "src/empty.ts", lines: [] },
			],
		},
	];

	assert.deepEqual(
		[manifestsOf(written), manifestsOf(reread)],
		[expected, expected],
	);
});

const writeFailureKind = async (
	session: Session,
	paths: readonly string[],
): Promise<string> => {
	const failed = await Effect.runPromise(
		Effect.flip(
			contextStore.write(session, ContextSelection.of({ paths: [...paths] })),
		),
	);
	return failed.match({ notValid: () => "notValid" });
};

it("write fails with NotValid on uninitialized repo even with empty paths, missing files, or directories", async () => {
	const uninitDir = await mkdtemp(join(tmpdir(), "context-uninit-write-"));
	const uninitSession = Session.of(
		Effect.runSync(DirectoryPath.from(uninitDir)),
		url,
	);
	const session = await preparedSession({
		"src/nested/a.ts": "const a = 1;\n",
	});
	const failures = await Promise.all([
		writeFailureKind(uninitSession, []),
		writeFailureKind(session, ["src/missing.ts"]),
		writeFailureKind(session, ["src/nested"]),
	]);

	assert.deepEqual(failures, ["notValid", "notValid", "notValid"]);
});

it("read fails with NotValid on uninitialized session or invalid context.yaml paths", async () => {
	const uninit = await mkdtemp(join(tmpdir(), "context-uninit-"));
	const missingSession = Session.of(
		Effect.runSync(DirectoryPath.from(uninit)),
		url,
	);
	const invalidManifests = [
		"files:\n  - path: /abs.ts\n    lines: []\n",
		"files:\n  - path: ../escape.ts\n    lines: []\n",
		"files:\n  - path: .git/HEAD\n    lines: []\n",
	];
	const missingErr = await Effect.runPromise(
		Effect.flip(contextStore.read(missingSession)),
	);
	const badResults = await Promise.all(
		invalidManifests.map(async (yamlText) => {
			const dir = await mkdtemp(join(tmpdir(), "context-bad-"));
			await writeFile(join(dir, "context.yaml"), yamlText);
			const session = Session.of(Effect.runSync(DirectoryPath.from(dir)), url);
			return Effect.runPromise(Effect.flip(contextStore.read(session)));
		}),
	);

	assert.deepEqual(
		[missingErr, ...badResults].map((err) =>
			err.match({ notValid: () => "notValid" }),
		),
		["notValid", "notValid", "notValid", "notValid"],
	);
});
