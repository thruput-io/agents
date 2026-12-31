import assert from "node:assert/strict";
import { EOL } from "node:os";
import { PassThrough } from "node:stream";
import { test as it } from "node:test";
import { Effect } from "effect";
import { Archive } from "../../domain/archive.ts";
import { DirectoryPath } from "../../domain/directory-path.ts";
import { HostError, UnknownFormat } from "../../domain/errors.ts";
import type { NotReviewable, PackagedChange } from "../../domain/index.ts";
import { Review } from "../../domain/review.ts";
import { RuleId } from "../../domain/rule-id.ts";
import { Session } from "../../domain/session.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { ThreadOperation } from "../../domain/thread-operation.ts";
import { Clean } from "../../domain/verdict.ts";
import { snapshotsOf } from "../shared/host-fetch.test-support.ts";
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

const bytesOf = (archive: Archive): readonly number[] =>
	archive.readBytes((bytes: Uint8Array) => [...bytes]);

it("get change checks the local repo and packs base and head zip archives without diffing", async () => {
	const asked: Recorded[] = [];
	const packaged = await Effect.runPromise(
		getChange(recordingClient(asked), url),
	);
	const projected = snapshotsOf(packaged).map(
		([readUrl, baseArchive, headArchive]) => [
			readUrl,
			baseArchive instanceof Archive,
			headArchive instanceof Archive,
			bytesOf(baseArchive),
			bytesOf(headArchive),
		],
	);

	assert.deepEqual(
		[asked, projected],
		[
			[
				[repoPath, ["main", "feature"]],
				[repoPath, ["main", "feature"]],
			],
			[[url, true, true, [...baseBytes], [...headBytes]]],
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
	const review = Review.of([Clean.of(RuleId.of("No silent catch"))]);
	const session = Session.of(
		Effect.runSync(DirectoryPath.from("/tmp/session")),
		url,
	);
	const host = GitHost.create(recordingClient([]), output);
	const returned = Effect.runSync(host.postReport(session, review));
	const printed = String(output.read());

	assert.deepEqual(
		[returned, printed],
		[review, `[{"ruleId":"No silent catch","type":"clean"}]${EOL}`],
	);
});

it("post report fails with a host error without printing for an unknown URL", () => {
	const output = new PassThrough();
	const host = GitHost.create(recordingClient([]), output);
	const session = Session.of(
		Effect.runSync(DirectoryPath.from("/tmp/session")),
		TargetUrl.of("https://host.test/change"),
	);
	const failed = Effect.runSync(
		Effect.flip(host.postReport(session, Review.of([]))),
	);

	assert.deepEqual([failed, output.readableLength], [HostError, 0]);
});

it("applyThreadOperation fails with HostError on local git repositories", () => {
	const host = GitHost.create(recordingClient([]), new PassThrough());
	const dir = Effect.runSync(DirectoryPath.from("/tmp/session"));
	const localSession = Session.of(dir, url);
	const foreignSession = Session.of(
		dir,
		TargetUrl.of("https://foreign.example/pull/1"),
	);
	const noneOp = ThreadOperation.none();
	const resolveOp = ThreadOperation.resolve("t-1");
	const errors = [
		resolveOp,
		ThreadOperation.reopen("t-2"),
		ThreadOperation.verifyLink("#1"),
	].map((op) =>
		Effect.runSync(Effect.flip(host.applyThreadOperation(op, localSession))),
	);
	const foreignError = Effect.runSync(
		Effect.flip(host.applyThreadOperation(resolveOp, foreignSession)),
	);

	assert.deepEqual(
		[
			errors,
			foreignError,
			Effect.runSync(host.applyThreadOperation(noneOp, localSession)),
		],
		[[HostError, HostError, HostError], UnknownFormat, noneOp],
	);
});
