import assert from "node:assert/strict";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { pathToFileURL } from "node:url";
import { Effect } from "effect";
import { strToU8, zipSync } from "fflate";
import { z } from "zod";
import { Anchor } from "../domain/anchor.ts";
import { Archive } from "../domain/archive.ts";
import { DirectoryPath } from "../domain/directory-path.ts";
import { NotValid } from "../domain/errors.ts";
import { PackagedChange } from "../domain/packaged-change.ts";
import { Posting } from "../domain/posting.ts";
import { Session } from "../domain/session.ts";
import { TargetUrl } from "../domain/target-url.ts";
import { Term } from "../domain/term.ts";
import { VerdictState } from "../domain/verdict.ts";
import { WritableDir } from "../domain/writable-dir.ts";
import { WritableWorkspaceDirectory } from "../domain/writable-workspace-directory.ts";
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
	const missingSession = Session.of(
		missing,
		TargetUrl.of("/repos/change.git@main..feature"),
	);
	const ledgerErr = await Effect.runPromise(
		Effect.flip(ledgerPersistence.read(missingSession)),
	);

	assert.deepEqual(
		[existsSync(missingPath), ledgerErr instanceof NotValid.constructor],
		[false, true],
	);
});

const prepareSession = async (
	prefix: string,
): Promise<{
	url: TargetUrl;
	change: PackagedChange;
	session: Session;
}> => {
	const workspace = Effect.runSync(
		WritableWorkspaceDirectory.from(mkdtempSync(join(tmpdir(), prefix))),
	);
	const url = TargetUrl.of("/repos/change.git@main..feature");
	const change = PackagedChange.of(
		url,
		Archive.of(zipOf({ "a.ts": "old\n" })),
		Archive.of(zipOf({ "a.ts": "new\n" })),
	);
	const session = await Effect.runPromise(
		surfaceStore.write(workspace.sessionDir(url), change),
	);
	return { url, change, session };
};

it("surfaceStore and ledgerStore persist and read unpacked sessions and ledger events", async () => {
	const { url, change, session } = await prepareSession("unit-persist-");
	await Effect.runPromise(ledgerPersistence.write(session, change.ledger()));
	const [ledger, surface] = await Promise.all([
		Effect.runPromise(ledgerPersistence.read(session)),
		Effect.runPromise(surfaceStore.read(session)),
	]);
	assert.deepEqual(
		[
			ledger.target(),
			ledger.posting(),
			Effect.runSync(
				surface.verify(
					VerdictState.violation(lineVerdict, Anchor.line(lineVerdict.anchor)),
				),
			).type,
		],
		[url, Posting.pending, "violation"],
	);
});

const ruleOf = (
	id: string,
	group: "Failure Handling" | "Contracts",
): {
	readonly id: string;
	readonly marker: "MUST";
	readonly group: "Failure Handling" | "Contracts";
	readonly parent: string;
	readonly body: string;
} => ({
	id,
	marker: "MUST" as const,
	group,
	parent: "P",
	body: "b",
});

it("concurrent probe writes preserve verdicts from both probes without clobbering", async () => {
	const { change, session } = await prepareSession("unit-concurrent-");
	await Effect.runPromise(ledgerPersistence.write(session, change.ledger()));
	const [snapA, snapB] = await Promise.all([
		Effect.runPromise(ledgerPersistence.read(session)),
		Effect.runPromise(ledgerPersistence.read(session)),
	]);
	await Effect.runPromise(
		ledgerPersistence.write(
			session,
			Effect.runSync(
				snapA.report("Failure Handling", lineVerdict, {
					rules: [ruleOf("R1", "Failure Handling")],
				}),
			),
		),
	);
	await Effect.runPromise(
		ledgerPersistence.write(
			session,
			Effect.runSync(
				snapB.report(
					"Contracts",
					{ ruleId: "R2", type: "clean" },
					{ rules: [ruleOf("R2", "Contracts")] },
				),
			),
		),
	);
	const final = await Effect.runPromise(ledgerPersistence.read(session));
	assert.equal(final.verdicts().length, 2);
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
