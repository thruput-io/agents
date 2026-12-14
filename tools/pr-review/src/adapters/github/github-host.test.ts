import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test as it } from "node:test";
import { Effect } from "effect";
import { strToU8, unzipSync, zipSync } from "fflate";
import type {
	PullSnapshot,
	ReviewEntry,
} from "../../codecs/adapters/github-address.ts";
import {
	AlreadyReviewed,
	HostError,
	Refused,
	TooLarge,
} from "../../domain/errors.ts";
import type { NotReviewable } from "../../domain/index.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import type { CreatedReviewOutput } from "../../generated/adapters/github/github.g.ts";
import { createGitHubClient, type GitHubClient } from "./github-client.ts";
import { GitHubHost } from "./github-host.ts";

type GeneratedGitHubApi = NonNullable<Parameters<typeof createGitHubClient>[0]>;

const OVERSIZED_FILES = 51;
const HTML_URL_KEY = "html_url";
const prUrl = TargetUrl.of("https://github.com/org/repo/pull/65/files?w=1");

const samplePr: PullSnapshot = {
	state: "open",
	mergeableState: "clean",
	changedFiles: 2,
	additions: 10,
	deletions: 4,
	baseSha: "base111",
	headSha: "head222",
};

const createdReview: CreatedReviewOutput = {
	id: 1,
	state: "COMMENTED",
	[HTML_URL_KEY]: "https://gh/r/1",
};

const clientWith = (overrides: Partial<GitHubClient> = {}): GitHubClient => ({
	getPull: (): Effect.Effect<PullSnapshot, HostError> =>
		Effect.succeed(samplePr),
	listReviews: (): Effect.Effect<readonly ReviewEntry[], HostError> =>
		Effect.succeed([]),
	downloadZipball: (): Effect.Effect<Uint8Array, HostError> =>
		Effect.succeed(zipSync({ "a.ts": strToU8("x") })),
	createReview: (): Effect.Effect<CreatedReviewOutput, HostError> =>
		Effect.succeed(createdReview),
	...overrides,
});

const failureOf = (overrides: Partial<GitHubClient>): Promise<NotReviewable> =>
	Effect.runPromise(
		Effect.flip(GitHubHost.create(clientWith(overrides)).getChange(prUrl)),
	);

it("getChange fetches base and head zipballs for an open reviewable PR", async () => {
	const host = GitHubHost.create(clientWith());

	const packaged = await Effect.runPromise(host.getChange(prUrl));
	const [returnedUrl, base, head] = await Effect.runPromise(
		packaged.readArchives(),
	);

	assert.deepEqual(
		[
			returnedUrl,
			base.readBytes((b) => b.byteLength > 0),
			head.readBytes((b) => b.byteLength > 0),
		],
		[prUrl, true, true],
	);
});

it("getChange rejects already-reviewed, closed, oversized, and failing PRs", async () => {
	const reviewedEntry: ReviewEntry = {
		state: "CHANGES_REQUESTED",
		commitId: "head222",
		body: "**Verdict: request-changes**",
	};

	const results = await Promise.all([
		failureOf({ listReviews: () => Effect.succeed([reviewedEntry]) }),
		failureOf({
			getPull: () => Effect.succeed({ ...samplePr, state: "closed" }),
		}),
		failureOf({
			getPull: () =>
				Effect.succeed({ ...samplePr, changedFiles: OVERSIZED_FILES }),
		}),
		failureOf({ getPull: () => Effect.fail(HostError) }),
	]);

	assert.deepEqual(results, [AlreadyReviewed, Refused, TooLarge, HostError]);
});

const zipApi = (
	zip: Uint8Array,
	seen: (readonly [string, string, string])[],
): GeneratedGitHubApi => ({
	pullsGet: (): ReturnType<GeneratedGitHubApi["pullsGet"]> =>
		Promise.reject(new Error("unused")),
	pullsListReviews: (): ReturnType<GeneratedGitHubApi["pullsListReviews"]> =>
		Promise.reject(new Error("unused")),
	pullsCreateReview: (): ReturnType<GeneratedGitHubApi["pullsCreateReview"]> =>
		Promise.reject(new Error("unused")),
	reposDownloadZipballArchive: (
		owner: string,
		repo: string,
		ref: string,
	): ReturnType<GeneratedGitHubApi["reposDownloadZipballArchive"]> => {
		seen.push([owner, repo, ref]);
		return Promise.resolve({
			status: 200,
			data: new Blob([Buffer.from(zip)]),
			headers: new Headers(),
		});
	},
});

it("createGitHubClient strips zipball prefix via generated zipball endpoint", async () => {
	const seen: (readonly [string, string, string])[] = [];
	const prefixedZip = zipSync({
		"org-repo-abc/src/a.cs": strToU8("class A {}"),
	});
	const client = createGitHubClient(zipApi(prefixedZip, seen));
	const host = GitHubHost.create({
		...clientWith(),
		downloadZipball: client.downloadZipball,
	});

	const packaged = await Effect.runPromise(host.getChange(prUrl));
	const [, base] = await Effect.runPromise(packaged.readArchives());

	assert.deepEqual(
		[seen[0], base.readBytes((b) => Object.keys(unzipSync(b)))],
		[["org", "repo", "base111"], ["src/a.cs"]],
	);
});
