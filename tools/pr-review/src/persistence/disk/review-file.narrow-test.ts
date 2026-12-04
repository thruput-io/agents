import assert from "node:assert/strict";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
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

const probeProgress = {
	probe: "probe",
	progress: {
		acknowledged: true as const,
		pageIndex: 1,
		ledger: [
			{
				rule: "Stated purpose",
				anchor: "a.ts:1",
				description: "Missing stated purpose",
			},
		],
	},
};

it("what is written for start, probe and posting is read back from the ledger folder with one file per probe", async () => {
	const dir = emptyDir();

	await Effect.runPromise(reviewFileAt(dir).writeStart(start, "pending"));
	assert.equal(existsSync(join(dir, "ledger", "probe-probe.json")), false);
	await Effect.runPromise(reviewFileAt(dir).writeProbe(probeProgress));
	await Effect.runPromise(reviewFileAt(dir).writePosting("posted"));
	assert.equal(existsSync(join(dir, "ledger", "probe-probe.json")), true);

	assert.deepEqual(await Effect.runPromise(reviewFileAt(dir).read()), {
		start,
		posting: "posted",
		probes: [probeProgress],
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

	await Effect.runPromise(reviewFileAt(dir).writeStart(start, "pending"));

	assert.deepEqual(await Effect.runPromise(reviewFileAt(dir).read()), {
		start,
		posting: "pending",
		probes: [],
	});
});

it("a file cannot be written where a file is in the way", async () => {
	const blocker = join(emptyDir(), "blocker");

	writeFileSync(blocker, "a file");

	const failed = await Effect.runPromise(
		Effect.flip(
			reviewFileAt(join(blocker, "nested")).writeStart(start, "pending"),
		),
	);

	assert.equal(failed instanceof WorkdirFailed, true);
});
