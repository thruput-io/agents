import assert from "node:assert/strict";
import { dirname, join, resolve } from "node:path";
import { test as it } from "node:test";
import { fileURLToPath } from "node:url";
import { Effect } from "effect";
import { strFromU8, unzipSync } from "fflate";
import type { Archive } from "../../domain/archive.ts";
import type { Host, NotReviewable } from "../../domain/host.ts";
import { HostError } from "../../domain/host-error.ts";
import type { PackagedChange } from "../../domain/packaged-change.ts";
import type { Outcome } from "../../domain/posting.ts";
import { urlAt } from "../../domain/sample.test-support.ts";
import type { TargetUrl } from "../../domain/target-url.ts";
import { GitHost } from "./git-host.ts";

const fixtureRoot = resolve(
	dirname(fileURLToPath(import.meta.url)),
	"../../../../../build/pr-review-fixture/served",
);
const fallback: Host = {
	canHandle: (to: TargetUrl): Effect.Effect<TargetUrl> => Effect.succeed(to),
	getChange: (): Effect.Effect<PackagedChange, NotReviewable> =>
		Effect.fail(HostError.create()),
	postReport: (_url: TargetUrl, outcome: Outcome): Effect.Effect<Outcome> =>
		Effect.succeed(outcome),
};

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
	const host = GitHost.create(fallback);
	const url: TargetUrl = urlAt(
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
	const host = GitHost.create(fallback);
	const url: TargetUrl = urlAt(
		`${join(fixtureRoot, "missing.git")}@main..first-review`,
	);
	const failed = await Effect.runPromise(
		Effect.flip(
			host
				.canHandle(url)
				.pipe(Effect.flatMap((handled: TargetUrl) => host.getChange(handled))),
		),
	);

	assert.equal(failed instanceof HostError, true);
});
