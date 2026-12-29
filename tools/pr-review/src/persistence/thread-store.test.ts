import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import { zipSync } from "fflate";
import { Archive } from "../domain/archive.ts";
import { DirectoryPath } from "../domain/directory-path.ts";
import { PackagedChange } from "../domain/packaged-change.ts";
import { PriorReview } from "../domain/prior-review.ts";
import { manifestsOf } from "../domain/review-threads.test-support.ts";
import { ReviewThreads } from "../domain/review-threads.ts";
import { Session } from "../domain/session.ts";
import { TargetUrl } from "../domain/target-url.ts";
import { surfaceStore } from "./surface-store.ts";
import { threadStore } from "./thread-store.ts";

const makeSession = async (): Promise<Session> => {
	const raw = await mkdtemp(join(tmpdir(), "thread-store-"));
	const dir = Effect.runSync(DirectoryPath.from(raw));
	return Session.of(dir, TargetUrl.of("https://github.com/o/r/pull/9"));
};

const sampleArchive = (): Archive =>
	Archive.of(
		zipSync({
			"src/a.ts": new TextEncoder().encode("export const a = 1;\n"),
		}),
	);

const seededOpenThreads = (): ReviewThreads =>
	ReviewThreads.of({
		threads: [
			{
				status: "open",
				id: "t-1",
				ruleId: "No silent catch",
				anchor: { file: "src/a.ts", line: 1 },
				revisit: "firstRevisit",
				comments: [{ author: "reviewer", body: "Broken catch" }],
			},
		],
	});

const settledThreads = (): ReviewThreads =>
	ReviewThreads.of({
		threads: [
			{
				status: "settled",
				id: "t-1",
				ruleId: "No silent catch",
				anchor: { file: "src/a.ts", line: 1 },
			},
		],
	});

it("surfaceStore.write initializes empty threads.yaml on first review", async () => {
	const session = await makeSession();
	const change = PackagedChange.of(
		session.targetUrl(),
		sampleArchive(),
		sampleArchive(),
	);
	await Effect.runPromise(surfaceStore.write(session, change));
	const loaded = await Effect.runPromise(threadStore.read(session));

	assert.deepEqual(manifestsOf(loaded), [{ threads: [] }]);
});

it("surfaceStore.write persists prior threads and threadStore.write updates them", async () => {
	const session = await makeSession();
	const change = PackagedChange.of(
		session.targetUrl(),
		sampleArchive(),
		sampleArchive(),
	).withPrior(PriorReview.of(sampleArchive(), seededOpenThreads()));
	await Effect.runPromise(surfaceStore.write(session, change));
	const initial = await Effect.runPromise(threadStore.read(session));
	await Effect.runPromise(threadStore.write(session, settledThreads()));
	const updated = await Effect.runPromise(threadStore.read(session));

	assert.deepEqual(
		[
			manifestsOf(initial)[0]?.threads[0]?.status,
			manifestsOf(updated)[0]?.threads[0]?.status,
		],
		["open", "settled"],
	);
});

it("threadStore.read fails with NotValid on uninitialized session or corrupt threads.yaml", async () => {
	const emptySession = await makeSession();
	const missingErr = await Effect.runPromise(
		Effect.flip(threadStore.read(emptySession)),
	);
	const corruptPath = emptySession
		.directory()
		.child("threads.yaml")
		.format((raw) => raw);
	await writeFile(corruptPath, "threads:\n  - status: bogus\n");
	const corruptErr = await Effect.runPromise(
		Effect.flip(threadStore.read(emptySession)),
	);

	assert.deepEqual(
		[missingErr, corruptErr].map((err) =>
			err.match({ notValid: (): string => "notValid" }),
		),
		["notValid", "notValid"],
	);
});
