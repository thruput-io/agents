import assert from "node:assert/strict";
import { dirname, join, resolve } from "node:path";
import { PassThrough } from "node:stream";
import { test as it } from "node:test";
import { fileURLToPath } from "node:url";
import { Effect } from "effect";
import { strFromU8, unzipSync } from "fflate";
import type { Archive } from "../../domain/archive.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { GitHost } from "./git-host.ts";
import { localGitClient } from "./git-tree.ts";

const fixtureRoot = resolve(
	dirname(fileURLToPath(import.meta.url)),
	"../../../../../build/pr-review-fixture/served",
);

const unzipStrings = (archive: Archive): Record<string, string> =>
	archive.readBytes((bytes) =>
		Object.fromEntries(
			Object.entries(unzipSync(bytes)).map(([name, content]) => [
				name,
				strFromU8(content),
			]),
		),
	);

it("get change packs base and head zip archives from a local repository on disk", async () => {
	const host = GitHost.create(localGitClient, new PassThrough());
	const url: TargetUrl = TargetUrl.of(
		`${join(fixtureRoot, "first-review.git")}@main..first-review`,
	);
	const [, base, head] = await Effect.runPromise(
		host.canHandle(url).pipe(
			Effect.flatMap((handled: TargetUrl) => host.getChange(handled)),
			Effect.flatMap((packaged) => packaged.readArchives()),
		),
	);
	const baseFiles = unzipStrings(base);
	const headFiles = unzipStrings(head);

	assert.deepEqual(
		[
			"src/Orders/LegacyHelper.cs" in baseFiles,
			"src/Orders/LegacyHelper.cs" in headFiles,
			"src/Orders/PaymentClient.cs" in headFiles,
			headFiles["src/Orders/OrderService.cs"]?.includes("ProcessOrder"),
		],
		[true, false, true, true],
	);
});

it("get change fails with a host error for a local repository that does not exist", async () => {
	const host = GitHost.create(localGitClient, new PassThrough());
	const url: TargetUrl = TargetUrl.of(
		`${join(fixtureRoot, "missing.git")}@main..first-review`,
	);
	const failed = await Effect.runPromise(
		Effect.flip(
			host
				.canHandle(url)
				.pipe(Effect.flatMap((handled: TargetUrl) => host.getChange(handled))),
		),
	);

	assert.deepEqual(
		[
			failed.match({
				unknownFormat: () => "unknownFormat",
				tooLarge: () => "tooLarge",
				refused: () => "refused",
				hostError: () => "hostError",
			}),
			failed.onCause({
				present: (err: Error) => err.message.length > 0,
				absent: () => false,
			}),
		],
		["hostError", true],
	);
});
