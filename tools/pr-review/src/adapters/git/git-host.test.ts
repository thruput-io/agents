import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { Archive } from "../../domain/archive.ts";
import type { Host, NotReviewable } from "../../domain/host.ts";
import { HostError } from "../../domain/host-error.ts";
import type { PackagedChange } from "../../domain/packaged-change.ts";
import type { Outcome } from "../../domain/posting.ts";
import { urlAt } from "../../domain/sample.test-support.ts";
import type { TargetUrl } from "../../domain/target-url.ts";
import { UnknownFormat } from "../../domain/unknown-format.ts";
import { GitHost } from "./git-host.ts";

type GitClient = Parameters<typeof GitHost.over>[0];

type Recorded = readonly (string | readonly [string, string])[];

const encoder = new TextEncoder();
const repoPath = "/repos/change.git";
const url: TargetUrl = urlAt(`${repoPath}@main..feature`);
const baseBytes = encoder.encode("base");
const headBytes = encoder.encode("head");
const fallback: Host = {
	canHandle: (to: TargetUrl): Effect.Effect<TargetUrl> => Effect.succeed(to),
	getChange: (): Effect.Effect<PackagedChange, NotReviewable> =>
		Effect.fail(HostError.create()),
	postReport: (_url: TargetUrl, outcome: Outcome): Effect.Effect<Outcome> =>
		Effect.succeed(outcome),
};

const getChange = (
	client: GitClient,
	given: TargetUrl,
): Effect.Effect<PackagedChange, NotReviewable> => {
	const host = GitHost.over(client, fallback);

	return host
		.canHandle(given)
		.pipe(Effect.flatMap((handled: TargetUrl) => host.getChange(handled)));
};

const recordingClient = (asked: Recorded[]): GitClient => ({
	checkRepo: (path: string, refs: readonly [string, string]): Promise<void> => {
		asked.push([path, refs]);
		return Promise.resolve();
	},
	zipRange: (
		path: string,
		refs: readonly [string, string],
	): Promise<readonly [Uint8Array, Uint8Array]> => {
		asked.push([path, refs]);
		return Promise.resolve([baseBytes, headBytes]);
	},
});

it("get change checks the local repo and packs base and head zip archives without diffing", async () => {
	const asked: Recorded[] = [];
	const [readUrl, baseArchive, headArchive] = await Effect.runPromise(
		getChange(recordingClient(asked), url).pipe(
			Effect.flatMap((packaged) => packaged.readArchives()),
		),
	);

	assert.deepEqual(
		[
			asked,
			readUrl,
			baseArchive instanceof Archive,
			headArchive instanceof Archive,
			baseArchive.readBytes((bytes) => [...bytes]),
			headArchive.readBytes((bytes) => [...bytes]),
		],
		[
			[
				[repoPath, ["main", "feature"]],
				[repoPath, ["main", "feature"]],
			],
			url,
			true,
			true,
			[...baseBytes],
			[...headBytes],
		],
	);
});

it("get change fails with a host error when git fails", async () => {
	const failing: GitClient = {
		...recordingClient([]),
		checkRepo: (): Promise<void> => Promise.reject(new Error("no repo")),
	};
	const failed = await Effect.runPromise(Effect.flip(getChange(failing, url)));

	assert.equal(failed instanceof HostError, true);
});

it("can handle does not ask git about an address of an unknown format", async () => {
	const asked: Recorded[] = [];
	const failed = await Effect.runPromise(
		Effect.flip(
			getChange(recordingClient(asked), urlAt("https://host.test/change")),
		),
	);

	assert.deepEqual([failed instanceof UnknownFormat, asked], [true, []]);
});
