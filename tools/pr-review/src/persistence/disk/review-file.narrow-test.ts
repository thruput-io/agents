import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import { NoReview } from "../../domain/no-review.ts";
import { WorkdirFailed } from "../../domain/workdir-failed.ts";
import { reviewFileAt } from "./review-file.ts";

const emptyDir = (): string => mkdtempSync(join(tmpdir(), "narrow-disk-"));

const start = {
	url: "https://host.test/change",
	pages: ["a.ts:1\tconst a = 1;"],
};

const acknowledged = {
	probe: "probe",
	recorded: { acknowledged: true as const },
};

const violation = {
	probe: "probe",
	recorded: {
		verdict: {
			rule: "Stated purpose",
			anchor: "a.ts:1",
			description: "Missing stated purpose",
		},
	},
};

const clean = {
	probe: "probe",
	recorded: {
		verdict: {
			rule: "Delete unused",
			verdict: "clean" as const,
		},
	},
};

it("recordings are appended as jsonl lines per probe and read back in order", async () => {
	const dir = emptyDir();

	const expected = [acknowledged, violation, clean];

	await Effect.runPromise(reviewFileAt(dir).write(start));
	assert.equal(existsSync(join(dir, "ledger", "probe.jsonl")), false);
	await Effect.runPromise(reviewFileAt(dir).append(acknowledged));
	await Effect.runPromise(reviewFileAt(dir).append(violation));
	await Effect.runPromise(reviewFileAt(dir).append(clean));
	assert.equal(existsSync(join(dir, "ledger", "probe.jsonl")), true);
	assert.equal(
		readFileSync(join(dir, "ledger", "probe.jsonl"), "utf8")
			.trimEnd()
			.split("\n").length,
		expected.length,
	);

	assert.deepEqual(await Effect.runPromise(reviewFileAt(dir).read()), {
		start,
		recordings: expected,
	});
});

it("an empty directory has nothing to read", async () => {
	const failed = await Effect.runPromise(
		Effect.flip(reviewFileAt(emptyDir()).read()),
	);

	assert.equal(failed instanceof NoReview, true);
});

it("writing creates the directory of the place when it does not exist yet", async () => {
	const dir = join(emptyDir(), "nested");

	await Effect.runPromise(reviewFileAt(dir).write(start));

	assert.deepEqual(await Effect.runPromise(reviewFileAt(dir).read()), {
		start,
		recordings: [],
	});
});

it("a file cannot be written where a file is in the way", async () => {
	const blocker = join(emptyDir(), "blocker");

	writeFileSync(blocker, "a file");

	const failed = await Effect.runPromise(
		Effect.flip(reviewFileAt(join(blocker, "nested")).write(start)),
	);

	assert.equal(failed instanceof WorkdirFailed, true);
});
