import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { strToU8, zipSync } from "fflate";
import { encode } from "../../codecs/adapters/github-address.ts";
import { HostError } from "../../domain/errors.ts";
import type { Verdict } from "../../domain/index.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import type {
	CreatedReview,
	CreateReviewBody,
	PullRequest,
	PullRequestReview,
} from "../../generated/adapters/github/client.g.ts";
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

const wireReviews: PullRequestReview[] = [
	{
		id: 5,
		state: "COMMENTED",
		[COMMIT_ID_KEY]: "head222",
		body: "ok",
		[HTML_URL_KEY]: "https://gh/5",
	},
];

const recordingClient = (sent: CreateReviewBody[]): GitHubClient => ({
	getPull: (): Effect.Effect<PullRequest, Error> => Effect.succeed(samplePr),
	listReviews: (): Effect.Effect<readonly PullRequestReview[], Error> =>
		Effect.succeed([]),
	downloadZipball: (): Effect.Effect<Uint8Array, Error> =>
		Effect.succeed(zipSync({ "a.ts": strToU8("x") })),
	createReview: (
		_coords: readonly [string, string, number],
		body: CreateReviewBody,
	): Effect.Effect<CreatedReview, Error> =>
		Effect.sync(() => {
			sent.push(body);
			return createdReview;
		}),
});

const okApi: GeneratedGitHubApi = {
	pullsGet: (): ReturnType<GeneratedGitHubApi["pullsGet"]> =>
		Promise.resolve({
			status: HTTP_OK,
			data: samplePr,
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
		createReview: (): Effect.Effect<CreatedReview, Error> =>
			Effect.fail(new Error("422")),
	});

	const error = await Effect.runPromise(
		Effect.flip(failing.postReport(prUrl, cleanVerdicts)),
	);

	assert.deepEqual(error, HostError.withDetails("422"));
});

it("createGitHubClient calls generated endpoints and fails on HTTP errors", async () => {
	const coords = Effect.runSync(encode(prUrl));
	const okClient = createGitHubClient(okApi);
	const failClient = createGitHubClient(failingApi);

	const pr = await Effect.runPromise(okClient.getPull(coords));
	const reviews = await Effect.runPromise(okClient.listReviews(coords));
	const created = await Effect.runPromise(
		okClient.createReview(coords, {
			[COMMIT_ID_KEY]: "head222",
			event: "APPROVE",
			body: "**Verdict: approve**",
			comments: [],
		}),
	);
	const err = await Effect.runPromise(Effect.flip(failClient.getPull(coords)));

	assert.deepEqual(
		[
			pr.head.sha,
			reviews[0]?.[COMMIT_ID_KEY],
			created.id,
			err instanceof Error,
		],
		["head222", "head222", 2, true],
	);
});
