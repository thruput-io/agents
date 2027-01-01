import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import type { Archive } from "../../domain/archive.ts";
import { HostError, Refused, UnknownFormat } from "../../domain/errors.ts";
import type { NotReviewable } from "../../domain/host.ts";
import type { PackagedChange } from "../../domain/packaged-change.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import {
	type GitPullRequest,
	GitPullRequestMergeStatus,
	GitPullRequestStatus,
} from "../../generated/adapters/azure/client.g.ts";
import { decode, encode } from "./azure-address.ts";

const PR_ID = 42;
const VALID_URL = TargetUrl.of(
	`https://dev.azure.com/my%20org/my%20proj/_git/my%20repo/pullrequest/${PR_ID}/files?_a=files#top`,
);
const BASE_BYTE = 11;
const HEAD_BYTE = 22;

const activePull: GitPullRequest = {
	pullRequestId: PR_ID,
	status: GitPullRequestStatus.active,
	mergeStatus: GitPullRequestMergeStatus.succeeded,
	lastMergeTargetCommit: { commitId: "base-sha-1" },
	lastMergeSourceCommit: { commitId: "head-sha-2" },
};

const pullWith = (overrides: Partial<GitPullRequest>): GitPullRequest => ({
	...activePull,
	...overrides,
});

it("encodes a dev.azure.com PR URL into frozen named path-parameter objects", () => {
	const target = Effect.runSync(encode(VALID_URL));
	const expectedPull = {
		organization: "my org",
		project: "my proj",
		repositoryId: "my repo",
		pullRequestId: PR_ID,
	};

	assert.deepEqual(
		[
			target.pullRequest(),
			target.threadsTarget(),
			target.repository(),
			Object.isFrozen(target),
		],
		[
			expectedPull,
			expectedPull,
			{
				organization: "my org",
				project: "my proj",
				repositoryId: "my repo",
			},
			true,
		],
	);
});

it("rejects non-Azure URLs, malformed encoding, zero PR IDs, and non-PR paths", () => {
	const reject = (raw: string): UnknownFormat =>
		Effect.runSync(Effect.flip(encode(TargetUrl.of(raw))));

	assert.deepEqual(
		[
			reject("https://github.com/org/repo/pull/42"),
			reject("/repos/change.git@main..feature"),
			reject("ftp://dev.azure.com/org/proj/_git/repo/pullrequest/42"),
			reject("https://dev.azure.com/org/proj/_git/repo/commits"),
			reject("https://dev.azure.com/org/proj/_git/repo/pullrequest/0"),
			reject("https://dev.azure.com/%E0%A4%A/proj/_git/repo/pullrequest/42"),
			reject("not-a-url"),
		],
		[
			UnknownFormat,
			UnknownFormat,
			UnknownFormat,
			UnknownFormat,
			UnknownFormat,
			UnknownFormat,
			UnknownFormat,
		],
	);
});

const readArchive = (archive: Archive): Uint8Array =>
	archive.readBytes((bytes) => bytes);

const collectSnapshots = (
	change: PackagedChange,
): readonly {
	readonly url: TargetUrl;
	readonly base: Uint8Array;
	readonly head: Uint8Array;
}[] => {
	const entries: {
		readonly url: TargetUrl;
		readonly base: Uint8Array;
		readonly head: Uint8Array;
	}[] = [];
	change.deliverSnapshotsTo({
		acceptSnapshots: (url: TargetUrl, base: Archive, head: Archive): void => {
			entries.push({ url, base: readArchive(base), head: readArchive(head) });
		},
	});
	return entries;
};

it("validates an active pull request and decodes archive bytes into a PackagedChange", () => {
	const baseSnapshot = Uint8Array.from([BASE_BYTE]);
	const headSnapshot = Uint8Array.from([HEAD_BYTE]);
	const target = Effect.runSync(encode(VALID_URL));
	const change = Effect.runSync(
		decode(target, Effect.succeed(baseSnapshot), Effect.succeed(headSnapshot)),
	);
	const validPull = Effect.runSync(
		target.reviewablePull(Effect.succeed(activePull)),
	);

	assert.deepEqual(
		[validPull, collectSnapshots(change)],
		[activePull, [{ url: VALID_URL, base: baseSnapshot, head: headSnapshot }]],
	);
});

it("refuses inactive or conflicting pull requests and rejects missing commit SHAs", () => {
	const target = Effect.runSync(encode(VALID_URL));
	const check = (overrides: Partial<GitPullRequest>): NotReviewable =>
		Effect.runSync(
			Effect.flip(target.reviewablePull(Effect.succeed(pullWith(overrides)))),
		);

	assert.deepEqual(
		[
			check({ status: GitPullRequestStatus.completed }),
			check({ mergeStatus: GitPullRequestMergeStatus.conflicts }),
			check({ lastMergeSourceCommit: {} }),
			check({ lastMergeTargetCommit: {} }),
		],
		[
			Refused,
			Refused,
			HostError.fromCause(new Error("pull request missing commit SHAs")),
			HostError.fromCause(new Error("pull request missing commit SHAs")),
		],
	);
});

it("maps upstream Errors from pull and archive fetches into HostError", () => {
	const target = Effect.runSync(encode(VALID_URL));
	const okBytes = new Uint8Array([BASE_BYTE]);
	const pullFailure = Effect.runSync(
		Effect.flip(target.reviewablePull(Effect.fail(new Error("pr fetch fail")))),
	);
	const zipFailure = Effect.runSync(
		Effect.flip(
			decode(
				target,
				Effect.fail(new Error("zip fetch fail")),
				Effect.succeed(okBytes),
			),
		),
	);

	assert.deepEqual(
		[pullFailure, zipFailure],
		[
			HostError.fromCause(new Error("pr fetch fail")),
			HostError.fromCause(new Error("zip fetch fail")),
		],
	);
});
