import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import { Workdir } from "./workdir.ts";
import { WorkdirFailed } from "./workdir-failed.ts";

it("a directory that can be written is a workdir", () => {
	const path = mkdtempSync(join(tmpdir(), "workdir-"));
	const created = Effect.runSync(Workdir.create({ path }));

	assert.equal(created instanceof Workdir, true);
});

it("a directory that cannot be created or written is a failed workdir", () => {
	const failed = Effect.runSync(
		Effect.flip(Workdir.create({ path: "/dev/null/workdir" })),
	);

	assert.deepEqual(failed, WorkdirFailed.create());
});
