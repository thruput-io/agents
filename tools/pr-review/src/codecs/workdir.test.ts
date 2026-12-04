import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import { Workdir } from "../domain/workdir.ts";
import { WorkdirFailed } from "../domain/workdir-failed.ts";
import { decodePrepareRequest } from "./main/prepare-request.ts";

it("a directory that can be written is a workdir", () => {
	const path = mkdtempSync(join(tmpdir(), "workdir-"));
	const created = Effect.runSync(
		decodePrepareRequest({ url: "https://host.test/change", workdir: path }),
	);

	assert.equal(created.workdir instanceof Workdir, true);
});

it("a directory that cannot be created or written is a failed workdir", () => {
	const failed = Effect.runSync(
		Effect.flip(
			decodePrepareRequest({
				url: "https://host.test/change",
				workdir: "/dev/null/cannot-create",
			}),
		),
	);

	assert.deepEqual(failed, WorkdirFailed.create());
});
