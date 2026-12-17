import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { strToU8, zipSync } from "fflate";
import { encode } from "../../codecs/adapters/github-address.ts";
import { HostError } from "../../domain/errors.ts";
import type { Verdict } from "../../domain/index.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import type {
	PullRequest,
	PullRequestReview,
	PullsCreateReviewBody,
} from "../../generated/adapters/github/client.g.ts";
import { createGitHubClient, type GitHubClient } from "./github-client.ts";
import { samplePr, sampleReview } from "./github-fixture.test-support.ts";
import { GitHubHost } from "./github-host.ts";

type GeneratedGitHubApi = NonNullable<Parameters<typeof createGitHubClient>[1]>;

const LINE = 19;
const HTTP_OK = 200;
const REVIEW_ID = 2;
const COMMIT_ID_KEY = "commit_id";
const prUrl = TargetUrl.of("https://github.com/org/repo/pull/65");
const created = sampleReview(REVIEW_ID, "CHANGES_REQUESTED");

const recordingClient = (sent: PullsCreateReviewBody[]): GitHubClient => ({
	getPull: (): Effect.Effect<PullRequest, Error> => Effect.succeed(samplePr),
	downloadZipball: (): Effect.Effect<Uint8Array, Error> =>
		Effect.succeed(zipSync({ "a.ts": strToU8("x") })),
	createReview: (
		_coords: readonly [string, string, number],
		body: PullsCreateReviewBody,
	): Effect.Effect<PullRequestReview, Error> =>
		Effect.sync(() => {
			sent.push(body);
			return created;
		}),
});

const okApi: GeneratedGitHubApi = {
	pullsGet: (): ReturnType<GeneratedGitHubApi["pullsGet"]> =>
		Promise.resolve({
			status: HTTP_OK,
			data: samplePr,
			headers: new Headers(),
		}),
	pullsCreateReview: (): ReturnType<GeneratedGitHubApi["pullsCreateReview"]> =>
		Promise.resolve({ status: HTTP_OK, data: created, headers: new Headers() }),
	reposDownloadZipballArchive: (): ReturnType<
		GeneratedGitHubApi["reposDownloadZipballArchive"]
	> =>
		Promise.resolve({
			status: 302,
			data: undefined,
			headers: new Headers(),
		}),
};

const verdictBatches: readonly (readonly Verdict[])[] = [
	[{ ruleId: "No silent catch", type: "clean" }],
	[
		{
			ruleId: "Tell, don't ask",
			type: "violation",
			description: "Queries state before acting",
			anchor: { file: "src/x.ts", line: LINE },
		},
	],
	[
		{
			ruleId: "No silent catch",
			type: "violation",
			description: "Missing file rule",
			anchor: { file: "src/y.ts" },
		},
	],
];

it("postReport sends APPROVE, LineAnchor inline comments, and FileAnchor body findings", async () => {
	const sent: PullsCreateReviewBody[] = [];
	const host = GitHubHost.create(recordingClient(sent));
	await Promise.all(
		verdictBatches.map((batch) =>
			Effect.runPromise(host.postReport(prUrl, batch)),
		),
	);

	assert.deepEqual(
		[
			sent[0]?.event,
			sent[1]?.event,
			sent[1]?.comments?.[0]?.line,
			sent[1]?.comments?.[0]?.body,
			sent[2]?.event,
			sent[2]?.comments?.length,
			sent[2]?.body?.includes(
				"`src/y.ts`: **[No silent catch](https://thruput.se/agents/#no-silent-catch)**",
			),
		],
		[
			"APPROVE",
			"REQUEST_CHANGES",
			LINE,
			"**[Tell, don't ask](https://thruput.se/agents/#tell-dont-ask)**\n\nQueries state before acting",
			"REQUEST_CHANGES",
			0,
			true,
		],
	);
});

it("postReport propagates HostError from the client", async () => {
	const failing = GitHubHost.create({
		...recordingClient([]),
		createReview: (): Effect.Effect<PullRequestReview, Error> =>
			Effect.fail(new Error("422")),
	});

	const error = await Effect.runPromise(
		Effect.flip(failing.postReport(prUrl, [{ ruleId: "G1", type: "clean" }])),
	);

	assert.deepEqual(error, HostError.fromCause(new Error("422")));
});

it("createGitHubClient calls generated endpoints and fails on HTTP errors", async () => {
	const coords = Effect.runSync(encode(prUrl));
	const okClient = createGitHubClient({}, okApi);
	const failClient = createGitHubClient(
		{},
		{
			...okApi,
			pullsGet: (): ReturnType<GeneratedGitHubApi["pullsGet"]> =>
				Promise.reject(new Error("404")),
		},
	);

	const pr = await Effect.runPromise(okClient.getPull(coords));
	const review = await Effect.runPromise(
		okClient.createReview(coords, {
			[COMMIT_ID_KEY]: "head222",
			event: "APPROVE",
			body: "ok",
			comments: [],
		}),
	);
	const bad = await Effect.runPromise(Effect.flip(failClient.getPull(coords)));

	assert.deepEqual(
		[pr.head.sha, review.id, bad instanceof Error],
		["head222", REVIEW_ID, true],
	);
});
