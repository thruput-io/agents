import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test as it } from "node:test";
import { Effect } from "effect";
import { strToU8, unzipSync, zipSync } from "fflate";
import {
	AlreadyReviewed,
	HostError,
	Refused,
	TooLarge,
} from "../../domain/errors.ts";
import type { NotReviewable } from "../../domain/index.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import type {
	CreatedReview,
	PullRequest,
	PullRequestReview,
} from "../../generated/adapters/github/client.g.ts";
import { createGitHubClient, type GitHubClient } from "./github-client.ts";
import { GitHubHost } from "./github-host.ts";

type GeneratedGitHubApi = NonNullable<Parameters<typeof createGitHubClient>[0]>;

const OVERSIZED_FILES = 51;
const HTML_URL_KEY = "html_url";
const CHANGED_FILES_KEY = "changed_files";
const MERGEABLE_STATE_KEY = "mergeable_state";
const COMMIT_ID_KEY = "commit_id";
const prUrl = TargetUrl.of("https://github.com/org/repo/pull/65/files?w=1");

const samplePr: PullRequest = {
	state: "open",
	[MERGEABLE_STATE_KEY]: "clean",
	[CHANGED_FILES_KEY]: 2,
	additions: 10,
	deletions: 4,
	base: { sha: "base111" },
	head: { sha: "head222" },
};

const createdReview: CreatedReview = {
	id: 1,
	state: "COMMENTED",
	[HTML_URL_KEY]: "https://gh/r/1",
};

const clientWith = (overrides: Partial<GitHubClient> = {}): GitHubClient => ({
	getPull: (): Effect.Effect<PullRequest, Error> => Effect.succeed(samplePr),
	listReviews: (): Effect.Effect<readonly PullRequestReview[], Error> =>
		Effect.succeed([]),
	downloadZipball: (): Effect.Effect<Uint8Array, Error> =>
		Effect.succeed(zipSync({ "a.ts": strToU8("x") })),
	createReview: (): Effect.Effect<CreatedReview, Error> =>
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
	const reviewedEntry: PullRequestReview = {
		id: 9,
		state: "CHANGES_REQUESTED",
		[COMMIT_ID_KEY]: "head222",
		body: "**Verdict: request-changes**",
		[HTML_URL_KEY]: "https://gh/r/9",
	};

	const results = await Promise.all([
		failureOf({ listReviews: () => Effect.succeed([reviewedEntry]) }),
		failureOf({
			getPull: () => Effect.succeed({ ...samplePr, state: "closed" }),
		}),
		failureOf({
			getPull: () =>
				Effect.succeed({ ...samplePr, [CHANGED_FILES_KEY]: OVERSIZED_FILES }),
		}),
		failureOf({ getPull: () => Effect.fail(new Error("boom")) }),
	]);

	assert.deepEqual(results, [
		AlreadyReviewed,
		Refused,
		TooLarge,
		HostError.withDetails("boom"),
	]);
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
