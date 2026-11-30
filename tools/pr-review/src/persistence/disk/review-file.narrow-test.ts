import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import type { StoredPlace } from "../../generated/perimeters/stored-place.g.ts";
import type { StoredRecording } from "../../generated/perimeters/stored-recording.g.ts";
import type { StoredStart } from "../../generated/perimeters/stored-start.g.ts";
import { reviewFileAt } from "./review-file.ts";

const SESSION = "00000000-0000-4000-8000-000000000000";

const emptyPlace = (): StoredPlace => ({
	session: SESSION,
	directory: mkdtempSync(join(tmpdir(), "narrow-disk-")),
});

const below = (place: StoredPlace): StoredPlace => ({
	session: SESSION,
	directory: join(place.directory, SESSION),
});

const start: StoredStart = {
	url: "https://host.test/change",
	pages: ["a.ts:1\tconst a = 1;"],
};

const turned: StoredRecording = { probe: "probe", recorded: "forward" };

it("what is written and appended is read back by a file object made later", async () => {
	const place = emptyPlace();

	await reviewFileAt(place).write(start);
	await reviewFileAt(place).append(turned);

	assert.deepEqual(await reviewFileAt(place).read(), {
		start,
		recordings: [turned],
	});
});

it("an empty directory has nothing to read", async () => {
	await assert.rejects(reviewFileAt(emptyPlace()).read(), { code: "ENOENT" });
});

it("a created place holds a file that can be written", async () => {
	const place = await reviewFileAt(below(emptyPlace())).create();

	await reviewFileAt(place).write(start);

	assert.deepEqual(await reviewFileAt(place).read(), {
		start,
		recordings: [],
	});
});

it("a place cannot be created where a file is in the way", async () => {
	const place = below(emptyPlace());

	writeFileSync(place.directory, "a file");

	await assert.rejects(reviewFileAt(below(place)).create(), {
		code: "ENOTDIR",
	});
});
