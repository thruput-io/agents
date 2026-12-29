import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import { strToU8, zipSync } from "fflate";
import { Archive } from "../domain/archive.ts";
import { DirectoryPath } from "../domain/directory-path.ts";
import type { FullContext } from "../domain/full-context.ts";
import { PackagedChange } from "../domain/packaged-change.ts";
import { Session } from "../domain/session.ts";
import { TargetUrl } from "../domain/target-url.ts";
import type { FullContextManifest } from "../generated/domain/domain.g.ts";
import { contextStore } from "./context-store.ts";
import { SessionCheckout } from "./session-checkout.ts";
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

const manifestsOf = (context: FullContext): readonly FullContextManifest[] => {
	const out: FullContextManifest[] = [];
	context.deliverTo({
		acceptManifest: (manifest: FullContextManifest): void => {
			out.push(manifest);
		},
	});
	return out;
};

it("read returns empty files immediately after session checkout initialization", async () => {
	const root = await mkdtemp(join(tmpdir(), "context-store-"));
	const session = Session.of(Effect.runSync(DirectoryPath.from(root)), url);
	const change = PackagedChange.of(
		url,
		zipArchive({}),
		zipArchive({ "src/a.ts": "export const a = 1;\n" }),
	);
	await Effect.runPromise(surfaceStore.write(session, change));
	const actual = await Effect.runPromise(
		SessionCheckout.forSession(session).readContext(),
	);

	assert.deepEqual(manifestsOf(actual), [{ files: [] }]);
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
