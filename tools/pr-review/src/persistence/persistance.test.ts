import assert from "node:assert/strict";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { pathToFileURL } from "node:url";
import { Effect } from "effect";
import { strToU8, zipSync } from "fflate";
import { z } from "zod";
import { Archive } from "../domain/archive.ts";
import { DirectoryPath } from "../domain/directory-path.ts";
import { NotValid, WorkdirFailed } from "../domain/errors.ts";
import { PackagedChange } from "../domain/packaged-change.ts";
import { Posting } from "../domain/posting.ts";
import { TargetUrl } from "../domain/target-url.ts";
import { Term } from "../domain/term.ts";
import { WritableDir } from "../domain/writable-dir.ts";
import { surfaceStore } from "./disk/surface-store.ts";
import { loadGovernance } from "./governance.ts";
import { ledgerPersistence } from "./ledger.ts";
import { readType, writeType } from "./persistance.ts";

const zipOf = (files: Record<string, string>): Uint8Array =>
	zipSync(
		Object.fromEntries(
			Object.entries(files).map(([name, text]) => [name, strToU8(text)]),
		),
	);

const lineVerdict = {
	ruleId: "R1",
	type: "violation" as const,
	anchor: { file: "a.ts", line: 1 },
	description: "bad",
};

it("readType and writeType validate and replace JSON files in a WritableDir", async () => {
	const root = mkdtempSync(join(tmpdir(), "unit-rw-"));
	const dest = WritableDir.verified(Effect.runSync(DirectoryPath.from(root)));
	const itemSchema = z.object({ id: z.string() });
	const jsonUrl = pathToFileURL(join(root, "item.json"));
	await writeType([dest, "item.json"], itemSchema, { id: "one" });
	await Promise.all([
		writeType([dest, "item.json"], itemSchema, { id: "two" }),
		readType(jsonUrl, itemSchema),
	]);
	const single = await readType(jsonUrl, itemSchema);
	assert.deepEqual(single, { id: "two" });
});

it("surfaceStore.write and ledgerStore.read refuse nonexistent directories without creating them", async () => {
	const root = mkdtempSync(join(tmpdir(), "unit-persist-"));
	const missingPath = join(root, "does-not-exist");
	const missing = Effect.runSync(DirectoryPath.from(missingPath));
	const change = PackagedChange.of(
		TargetUrl.of("/repos/change.git@main..feature"),
		Archive.of(zipOf({})),
		Archive.of(zipOf({})),
	);
	const [writeErr, ledgerErr] = await Promise.all([
		Effect.runPromise(Effect.flip(surfaceStore.write(missing, change))),
		Effect.runPromise(Effect.flip(ledgerPersistence.read(missing))),
	]);

	assert.deepEqual(
		[
			existsSync(missingPath),
			writeErr instanceof WorkdirFailed.constructor,
			ledgerErr instanceof NotValid.constructor,
		],
		[false, true, true],
	);
});

it("surfaceStore and ledgerStore persist and read unpacked sessions and ledger events", async () => {
	const root = Effect.runSync(
		DirectoryPath.from(mkdtempSync(join(tmpdir(), "unit-persist-"))),
	);
	const url = TargetUrl.of("/repos/change.git@main..feature");
	const change = PackagedChange.of(
		url,
		Archive.of(zipOf({ "a.ts": "old\n" })),
		Archive.of(zipOf({ "a.ts": "new\n" })),
	);
	const session = await Effect.runPromise(surfaceStore.write(root, change));
	await Effect.runPromise(
		ledgerPersistence.write(
			session,
			change.ledger().acknowledge("Failure Handling", 1),
		),
	);
	const [ledger, surface] = await Promise.all([
		Effect.runPromise(ledgerPersistence.read(session)),
		Effect.runPromise(surfaceStore.read(session)),
	]);
	assert.deepEqual(
		[
			ledger.target(),
			ledger.posting(),
			Effect.runSync(surface.verify(lineVerdict)).type,
		],
		[url, Posting.from("pending"), "violation"],
	);
});

it("concurrent probe writes preserve verdicts from both probes without clobbering", async () => {
	const root = Effect.runSync(
		DirectoryPath.from(mkdtempSync(join(tmpdir(), "unit-concurrent-"))),
	);
	const url = TargetUrl.of("/repos/change.git@main..feature");
	const change = PackagedChange.of(
		url,
		Archive.of(zipOf({ "a.ts": "old\n" })),
		Archive.of(zipOf({ "a.ts": "new\n" })),
	);
	const session = await Effect.runPromise(surfaceStore.write(root, change));
	await Effect.runPromise(ledgerPersistence.write(session, change.ledger()));
	const [snapA, snapB] = await Promise.all([
		Effect.runPromise(ledgerPersistence.read(session)),
		Effect.runPromise(ledgerPersistence.read(session)),
	]);
	await Effect.runPromise(
		ledgerPersistence.write(session, snapA.acknowledge("Failure Handling", 1)),
	);
	await Effect.runPromise(
		ledgerPersistence.write(session, snapB.acknowledge("Contracts", 2)),
	);
	const final = await Effect.runPromise(ledgerPersistence.read(session));
	assert.deepEqual(
		[
			Effect.runSync(final.acknowledged("Failure Handling")).target(),
			Effect.runSync(final.acknowledged("Contracts")).target(),
		],
		[url, url],
	);
});

it("loadGovernance reads bundled rules, probes, and full governance corpus", async () => {
	const skillRoot = new URL("../../../../skills/pr-review/", import.meta.url);
	const governance = await loadGovernance(skillRoot);
	assert.deepEqual(
		[
			governance.rules().rules.length > 0,
			governance.probes().launchTargets().length > 0,
			Effect.runSync(governance.define(Effect.runSync(Term.from("Primitive"))))
				.id,
		],
		[true, true, "Primitive"],
	);
});
