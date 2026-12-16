import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test as it } from "node:test";
import { faker } from "@faker-js/faker";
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
import {
	getPullsCreateReviewResponseMock,
	getPullsGetResponseMock,
	type PullRequest,
	type PullRequestReview,
} from "../../generated/adapters/github/client.g.ts";
import { createGitHubClient, type GitHubClient } from "./github-client.ts";
import { GitHubHost } from "./github-host.ts";

type GeneratedGitHubApi = NonNullable<Parameters<typeof createGitHubClient>[0]>;

const OVERSIZED_FILES = 101;
const HTTP_OK = 200;
const REVIEWED_ID = 9;
const CHANGED_FILES = 2;
const ADDITIONS = 10;
const DELETIONS = 4;
const CHANGED_FILES_KEY = "changed_files";
const MERGEABLE_STATE_KEY = "mergeable_state";
const COMMIT_ID_KEY = "commit_id";
const prUrl = TargetUrl.of("https://github.com/org/repo/pull/65/files?w=1");

faker.seed(1);
const basePr = getPullsGetResponseMock();
const samplePr: PullRequest = {
	...basePr,
	state: "open",
	[MERGEABLE_STATE_KEY]: "clean",
	[CHANGED_FILES_KEY]: CHANGED_FILES,
	additions: ADDITIONS,
	deletions: DELETIONS,
	base: { ...basePr.base, sha: "base111" },
	head: { ...basePr.head, sha: "head222" },
};
const sampleReview: PullRequestReview = getPullsCreateReviewResponseMock({
	id: 1,
	state: "COMMENTED",
});

const clientWith = (overrides: Partial<GitHubClient> = {}): GitHubClient => ({
	getPull: (): Effect.Effect<PullRequest, Error> => Effect.succeed(samplePr),
	listReviews: (): Effect.Effect<readonly PullRequestReview[], Error> =>
		Effect.succeed([]),
	downloadZipball: (): Effect.Effect<Uint8Array, Error> =>
		Effect.succeed(zipSync({ "a.ts": strToU8("x") })),
	createReview: (): Effect.Effect<PullRequestReview, Error> =>
		Effect.succeed(sampleReview),
	...overrides,
});

const failureOf = (overrides: Partial<GitHubClient>): Promise<NotReviewable> =>
	Effect.runPromise(
		Effect.flip(GitHubHost.create(clientWith(overrides)).getChange(prUrl)),
	);

it("getChange fetches base and head zipballs for an open reviewable PR", async () => {
	const downloaded: string[] = [];
	const host = GitHubHost.create(
		clientWith({
			downloadZipball: (
				_coords: readonly [string, string],
				ref: string,
			): Effect.Effect<Uint8Array, Error> =>
				Effect.sync(() => {
					downloaded.push(ref);
					return zipSync({ "src/a.cs": strToU8(ref) });
				}),
		}),
	);

	const packaged = await Effect.runPromise(host.getChange(prUrl));
	const [returnedUrl, base, head] = await Effect.runPromise(
		packaged.readArchives(),
	);

	assert.deepEqual(
		[
			returnedUrl,
			downloaded,
			base.readBytes((b) => Object.keys(unzipSync(b))),
			head.readBytes((b) => Object.keys(unzipSync(b))),
		],
		[prUrl, ["base111", "head222"], ["src/a.cs"], ["src/a.cs"]],
	);
});

it("getChange rejects already-reviewed, closed, oversized, and failing PRs", async () => {
	const reviewedEntry: PullRequestReview = {
		...sampleReview,
		id: REVIEWED_ID,
		state: "CHANGES_REQUESTED",
		[COMMIT_ID_KEY]: "head222",
		body: "**Verdict: request-changes**",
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
			status: HTTP_OK,
			data: new Blob([Buffer.from(zip)]),
			headers: new Headers(),
		});
	},
});

it("createGitHubClient strips zipball prefix via generated zipball endpoint", async () => {
	const rawZip = zipSync({ "org-repo-abc123/src/a.cs": strToU8("class A {}") });
	const seen: (readonly [string, string, string])[] = [];
	const okClient = createGitHubClient(zipApi(rawZip, seen));

	const packaged = await Effect.runPromise(
		GitHubHost.create({
			...clientWith(),
			downloadZipball: okClient.downloadZipball,
		}).getChange(prUrl),
	);
	const [, base] = await Effect.runPromise(packaged.readArchives());

	assert.deepEqual(
		[seen, base.readBytes((b) => Object.keys(unzipSync(b)))],
		[
			[
				["org", "repo", "base111"],
				["org", "repo", "head222"],
			],
			["src/a.cs"],
		],
	);
});
