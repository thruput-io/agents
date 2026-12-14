import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { strToU8, zipSync } from "fflate";
import {
	encode,
	type GitHubTarget,
	type PullSnapshot,
	type ReviewEntry,
} from "../../codecs/adapters/github-address.ts";
import { HostError } from "../../domain/errors.ts";
import type { Verdict } from "../../domain/index.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import type {
	CreatedReviewOutput,
	CreateReviewBody,
} from "../../generated/adapters/github/github.g.ts";
import { createGitHubClient, type GitHubClient } from "./github-client.ts";
import { GitHubHost } from "./github-host.ts";

type GeneratedGitHubApi = NonNullable<Parameters<typeof createGitHubClient>[0]>;

const VIOLATION_LINE = 23;
const HTTP_OK = 200;
const HTML_URL_KEY = "html_url";
const COMMIT_ID_KEY = "commit_id";
const CHANGED_FILES_KEY = "changed_files";
const MERGEABLE_STATE_KEY = "mergeable_state";

const prUrl = TargetUrl.of("https://github.com/org/repo/pull/65");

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
	id: 2,
	state: "CHANGES_REQUESTED",
	[HTML_URL_KEY]: "https://github.com/org/repo/pull/65#pullrequestreview-2",
};

const cleanVerdicts: readonly Verdict[] = [{ ruleId: "R1", type: "clean" }];

const lineViolations: readonly Verdict[] = [
	{
		ruleId: "R1",
		type: "violation",
		description: "Swallows error",
		anchor: { file: "src/a.cs", line: VIOLATION_LINE },
	},
];

const fileViolations: readonly Verdict[] = [
	{
		ruleId: "R2",
		type: "violation",
		description: "Missing header",
		anchor: { file: "src/b.cs" },
	},
];

const wirePull = {
	state: "open",
	[MERGEABLE_STATE_KEY]: "clean",
	[CHANGED_FILES_KEY]: 1,
	additions: 3,
	deletions: 1,
	base: { sha: "b1" },
	head: { sha: "h2" },
};

const wireReviews = [
	{
		id: 5,
		state: "COMMENTED",
		[COMMIT_ID_KEY]: "h2",
		body: "ok",
		[HTML_URL_KEY]: "https://gh/5",
	},
];

const recordingClient = (sent: CreateReviewBody[]): GitHubClient => ({
	getPull: (): Effect.Effect<PullSnapshot, HostError> =>
		Effect.succeed(samplePr),
	listReviews: (): Effect.Effect<readonly ReviewEntry[], HostError> =>
		Effect.succeed([]),
	downloadZipball: (): Effect.Effect<Uint8Array, HostError> =>
		Effect.succeed(zipSync({ "a.ts": strToU8("x") })),
	createReview: (
		_target: GitHubTarget,
		body: CreateReviewBody,
	): Effect.Effect<CreatedReviewOutput, HostError> =>
		Effect.sync(() => {
			sent.push(body);
			return createdReview;
		}),
});

it("postReport sends APPROVE, LineAnchor inline comments, and FileAnchor body findings", async () => {
	const sent: CreateReviewBody[] = [];
	const host = GitHubHost.create(recordingClient(sent));

	await Effect.runPromise(host.postReport(prUrl, cleanVerdicts));
	await Effect.runPromise(host.postReport(prUrl, lineViolations));
	await Effect.runPromise(host.postReport(prUrl, fileViolations));

	assert.deepEqual(
		[
			sent[0]?.event,
			sent[1]?.event,
			sent[1]?.comments[0]?.line,
			sent[2]?.event,
			sent[2]?.comments.length,
			sent[2]?.body.includes("`src/b.cs`"),
		],
		["APPROVE", "REQUEST_CHANGES", VIOLATION_LINE, "REQUEST_CHANGES", 0, true],
	);
});

it("postReport propagates HostError from the client", async () => {
	const failing = GitHubHost.create({
		...recordingClient([]),
		createReview: (): Effect.Effect<CreatedReviewOutput, HostError> =>
			Effect.fail(HostError),
	});

	const error = await Effect.runPromise(
		Effect.flip(failing.postReport(prUrl, cleanVerdicts)),
	);

	assert.equal(error, HostError);
});

const okApi: GeneratedGitHubApi = {
	pullsGet: (): ReturnType<GeneratedGitHubApi["pullsGet"]> =>
		Promise.resolve({
			status: HTTP_OK,
			data: wirePull,
			headers: new Headers(),
		}),
	pullsListReviews: (): ReturnType<GeneratedGitHubApi["pullsListReviews"]> =>
		Promise.resolve({
			status: HTTP_OK,
			data: wireReviews,
			headers: new Headers(),
		}),
	pullsCreateReview: (): ReturnType<GeneratedGitHubApi["pullsCreateReview"]> =>
		Promise.resolve({
			status: HTTP_OK,
			data: createdReview,
			headers: new Headers(),
		}),
	reposDownloadZipballArchive: (): ReturnType<
		GeneratedGitHubApi["reposDownloadZipballArchive"]
	> =>
		Promise.resolve({
			status: HTTP_OK,
			data: new Blob([]),
			headers: new Headers(),
		}),
};

const failingApi: GeneratedGitHubApi = {
	...okApi,
	pullsGet: (): ReturnType<GeneratedGitHubApi["pullsGet"]> =>
		Promise.reject(new Error("404")),
};

it("createGitHubClient decodes generated responses and fails with HostError on HTTP errors", async () => {
	const target = Effect.runSync(encode(prUrl, undefined));
	const okClient = createGitHubClient(okApi);
	const failClient = createGitHubClient(failingApi);

	const pr = await Effect.runPromise(okClient.getPull(target));
	const reviews = await Effect.runPromise(okClient.listReviews(target));
	const created = await Effect.runPromise(
		okClient.createReview(target, {
			[COMMIT_ID_KEY]: "h2",
			event: "APPROVE",
			body: "**Verdict: approve**",
			comments: [],
		}),
	);
	const notFound = await Effect.runPromise(
		Effect.flip(failClient.getPull(target)),
	);

	assert.deepEqual(
		[pr.headSha, reviews[0]?.commitId, created.id, notFound],
		["h2", "h2", 2, HostError],
	);
});
