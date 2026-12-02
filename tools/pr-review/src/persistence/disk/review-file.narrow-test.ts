import assert from "node:assert/strict";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { reviewFileAt } from "./review-file.ts";

const SESSION = "00000000-0000-4000-8000-000000000000";

const emptyPlace = (): {
	readonly session: string;
	readonly directory: string;
} => ({
	session: SESSION,
	directory: mkdtempSync(join(tmpdir(), "narrow-disk-")),
});

const below = (place: {
	readonly session: string;
	readonly directory: string;
}): { readonly session: string; readonly directory: string } => ({
	session: SESSION,
	directory: join(place.directory, SESSION),
});

const start = {
	url: "https://host.test/change",
	pages: ["a.ts:1\tconst a = 1;"],
};

const turned = { probe: "probe", recorded: "forward" as const };

it("what is written and appended is read back from the ledger folder with one file per probe", async () => {
	const place = emptyPlace();

	await reviewFileAt(place).write(start);
	assert.equal(
		existsSync(join(place.directory, "ledger", "probe.jsonl")),
		false,
	);
	await reviewFileAt(place).append(turned);
	assert.equal(
		existsSync(join(place.directory, "ledger", "probe.jsonl")),
		true,
	);

	assert.deepEqual(await reviewFileAt(place).read(), {
		start,
		recordings: [turned],
	});
});

it("an empty directory has nothing to read", async () => {
	await assert.rejects(reviewFileAt(emptyPlace()).read(), { code: "ENOENT" });
});

it("writing creates the directory of the place when it does not exist yet", async () => {
	const place = below(emptyPlace());

	await reviewFileAt(place).write(start);

	assert.deepEqual(await reviewFileAt(place).read(), {
		start,
		recordings: [],
	});
});

it("a file cannot be written where a file is in the way", async () => {
	const place = below(emptyPlace());

	writeFileSync(place.directory, "a file");

	await assert.rejects(reviewFileAt(below(place)).write(start), {
		code: "ENOTDIR",
	});
});
