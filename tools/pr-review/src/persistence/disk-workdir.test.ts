import assert from "node:assert/strict";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import { PostingFailed, PostingPending } from "../domain/posting.ts";
import { TargetUrl } from "../domain/target-url.ts";
import { diskWorkdir } from "./disk-workdir.ts";

it("diskWorkdir.open refuses nonexistent sessions without creating directories", async () => {
	const parent = mkdtempSync(join(tmpdir(), "unit-workdir-"));
	const missingPath = join(parent, "does-not-exist");

	const err = await Effect.runPromise(
		Effect.flip(diskWorkdir(missingPath).open()),
	);

	assert.deepEqual(
		[
			err.match({ notValid: (): string => "notValid" }),
			existsSync(missingPath),
		],
		["notValid", false],
	);
});

it("diskWorkdir persists targetUrl and updates posting state across open", async () => {
	const sessionDir = mkdtempSync(join(tmpdir(), "unit-workdir-rw-"));
	const ensured = await Effect.runPromise(diskWorkdir(sessionDir).ensure());
	await Effect.runPromise(
		ensured.saveTarget(TargetUrl.of("/repos/change.git@main..feature")),
	);
	const [savedUrl, initialPosting] = await Effect.runPromise(ensured.review());
	await Effect.runPromise(ensured.markFailed());
	const reopened = await Effect.runPromise(diskWorkdir(sessionDir).open());
	const [, updatedPosting] = await Effect.runPromise(reopened.review());

	assert.deepEqual(
		[savedUrl, initialPosting, updatedPosting],
		[
			TargetUrl.of("/repos/change.git@main..feature"),
			PostingPending,
			PostingFailed,
		],
	);
});
