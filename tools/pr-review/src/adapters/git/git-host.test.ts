import assert from "node:assert/strict";
import { EOL } from "node:os";
import { PassThrough } from "node:stream";
import { test as it } from "node:test";
import { Effect } from "effect";
import { Archive } from "../../domain/archive.ts";
import { HostError, UnknownFormat } from "../../domain/errors.ts";
import type { NotReviewable } from "../../domain/host.ts";
import type { Verdict } from "../../domain/index.ts";
import type { PackagedChange } from "../../domain/packaged-change.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { GitHost } from "./git-host.ts";

type GitClient = Parameters<typeof GitHost.create>[0];

type Recorded = readonly (string | readonly [string, string])[];

const encoder = new TextEncoder();
const repoPath = "/repos/change.git";
const url: TargetUrl = TargetUrl.of(`${repoPath}@main..feature`);
const baseBytes = encoder.encode("base");
const headBytes = encoder.encode("head");

const getChange = (
	client: GitClient,
	given: TargetUrl,
): Effect.Effect<PackagedChange, NotReviewable> => {
	const host = GitHost.create(client, new PassThrough());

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

	assert.deepEqual(failed, HostError.fromCause(new Error("no repo")));
});

it("can handle does not ask git about an address of an unknown format", async () => {
	const asked: Recorded[] = [];
	const failed = await Effect.runPromise(
		Effect.flip(
			getChange(
				recordingClient(asked),
				TargetUrl.of("https://host.test/change"),
			),
		),
	);

	assert.deepEqual([failed, asked], [UnknownFormat, []]);
});

it("post report prints verdicts to the output stream and returns them", () => {
	const output = new PassThrough();
	const verdicts: readonly Verdict[] = [
		{ type: "clean", ruleId: "No silent catch" },
	];
	const host = GitHost.create(recordingClient([]), output);
	const returned = Effect.runSync(host.postReport(url, verdicts));
	const printed = String(output.read());

	assert.deepEqual(
		[returned, printed],
		[verdicts, `[{"type":"clean","ruleId":"No silent catch"}]${EOL}`],
	);
});

it("post report fails with a host error without printing for an unknown URL", () => {
	const output = new PassThrough();
	const host = GitHost.create(recordingClient([]), output);
	const failed = Effect.runSync(
		Effect.flip(host.postReport(TargetUrl.of("https://host.test/change"), [])),
	);

	assert.deepEqual([failed, output.readableLength], [HostError, 0]);
});
