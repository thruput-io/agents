import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import { strToU8, zipSync } from "fflate";
import { encodeCheckoutDir } from "../../codecs/persistence/session-place.ts";
import { Archive } from "../../domain/archive.ts";
import { HostError } from "../../domain/host-error.ts";
import type { PackagedChange } from "../../domain/packaged-change.ts";
import type { Page } from "../../domain/page.ts";
import { urlAt, workdirAt } from "../../domain/sample.test-support.ts";
import type { TargetUrl } from "../../domain/target-url.ts";
import type { Workdir } from "../../domain/workdir.ts";
import { diskChangeUnpacker } from "./change-unpacker.ts";

const emptyWorkdir = (): Workdir =>
	workdirAt(mkdtempSync(join(tmpdir(), "unit-unpacker-")));

const zipOf = (files: Record<string, string>): Archive =>
	Archive.of(
		zipSync(
			Object.fromEntries(
				Object.entries(files).map(([name, text]) => [name, strToU8(text)]),
			),
		),
	);

const packagedOf = (base: Archive, head: Archive): PackagedChange => ({
	readArchives: (): Effect.Effect<readonly [TargetUrl, Archive, Archive]> =>
		Effect.succeed([urlAt("/repos/change.git@main..feature"), base, head]),
});

const pageTexts = (found: readonly Page[]): readonly string[] =>
	found.map((page: Page) => page.text);

it("unpacks head files to repo, strips .git, and diffs base vs head into pages", async () => {
	const base = zipOf({
		"same.ts": "unchanged\n",
		"src/one.ts": "first\nold\n",
		"gone.ts": "removed\n",
	});
	const head = zipOf({
		".git/config": "evil",
		"same.ts": "unchanged\n",
		"src/one.ts": "first\nnew\nadded\n",
		"two.ts": "eleven\n",
	});
	const change = await Effect.runPromise(
		diskChangeUnpacker.unpack(packagedOf(base, head), emptyWorkdir()),
	);
	const repoDir = Effect.runSync(encodeCheckoutDir(change.inSession()));
	const pages = change.started((_url, _session, found: readonly Page[]) =>
		pageTexts(found),
	);

	assert.deepEqual(
		[
			pages,
			readFileSync(join(repoDir, "two.ts"), "utf8"),
			existsSync(join(repoDir, ".git")),
		],
		[
			["\tfirst\nsrc/one.ts:2\tnew\nsrc/one.ts:3\tadded", "two.ts:1\televen"],
			"eleven\n",
			false,
		],
	);
});

it("rejects zip entries attempting path traversal (Zip Slip)", async () => {
	const evil = zipOf({ "../escape.txt": "pwned" });
	const failed = await Effect.runPromise(
		Effect.flip(
			diskChangeUnpacker.unpack(packagedOf(zipOf({}), evil), emptyWorkdir()),
		),
	);

	assert.equal(failed instanceof HostError, true);
});
