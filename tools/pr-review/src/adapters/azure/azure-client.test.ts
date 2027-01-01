import assert from "node:assert/strict";
import { test as it, mock } from "node:test";
import { Effect } from "effect";
import { encode as encodeAddress } from "../../codecs/adapters/azure-address.ts";
import { encode as encodeReview } from "../../codecs/adapters/azure-review.ts";
import { Review } from "../../domain/review.ts";
import { RuleId } from "../../domain/rule-id.ts";
import { ValidLineAnchor } from "../../domain/surface.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { Description, Violation } from "../../domain/verdict.ts";
import type { GitPullRequest } from "../../generated/adapters/azure/client.g.ts";
import { HTTP_OK, jsonResponse } from "../shared/host-fetch.test-support.ts";
import { AzureClient } from "./azure-client.ts";

const HTTP_CREATED = 201;
const HTTP_ACCEPTED = 202;
const HTTP_SERVER_ERROR = 500;
const BASE_PR_API =
	"https://dev.azure.com/org/proj/_apis/git/repositories/repo/pullRequests/42";
const EXPECTED_SUBMIT_URLS = [
	`${BASE_PR_API}/attachments/review-ledger-head-1.txt?api-version=7.1`,
	`${BASE_PR_API}/threads?api-version=7.1`,
	`${BASE_PR_API}/reviewers/bot-1?api-version=7.1`,
];
const TARGET = Effect.runSync(
	encodeAddress(
		TargetUrl.of("https://dev.azure.com/org/proj/_git/repo/pullrequest/42"),
	),
);
const PULL: GitPullRequest = {
	pullRequestId: 42,
	lastMergeTargetCommit: { commitId: "base-1" },
	lastMergeSourceCommit: { commitId: "head-1" },
};
const VIOLATING_REVIEW = Review.of([
	Violation.of(
		RuleId.of("No silent catch"),
		ValidLineAnchor.of({ file: "src/a.ts", line: 4 }),
		Description.of("Swallowed"),
	),
]);
const SUBMISSION = Effect.runSync(encodeReview(PULL, VIOLATING_REVIEW));
const ZIP_BYTE = 7;

it("fetches pull requests and fails on non-200 HTTP status", async () => {
	const client = AzureClient.create({});
	const okMock = mock.method(globalThis, "fetch", () =>
		Promise.resolve(jsonResponse(PULL, HTTP_OK)),
	);
	const fetched = await Effect.runPromise(client.getPull(TARGET));
	okMock.mock.restore();

	const failMock = mock.method(globalThis, "fetch", () =>
		Promise.resolve(jsonResponse({ message: "err" }, HTTP_SERVER_ERROR)),
	);
	const failed = await Effect.runPromise(Effect.flip(client.getPull(TARGET)));
	failMock.mock.restore();

	assert.deepEqual(
		[fetched, failed],
		[PULL, new Error(`Azure DevOps HTTP ${HTTP_SERVER_ERROR}`)],
	);
});

it("downloads base and head commit zips and fails on non-OK HTTP responses", async () => {
	const client = AzureClient.create({});
	const bytes = new Uint8Array([ZIP_BYTE]);
	const okMock = mock.method(globalThis, "fetch", () =>
		Promise.resolve(new Response(new Blob([bytes]), { status: HTTP_OK })),
	);
	const base = await Effect.runPromise(client.downloadBaseZip(TARGET, PULL));
	const head = await Effect.runPromise(client.downloadHeadZip(TARGET, PULL));
	okMock.mock.restore();

	const failMock = mock.method(globalThis, "fetch", () =>
		Promise.resolve(
			new Response("missing", {
				status: HTTP_SERVER_ERROR,
				statusText: "Bad Gateway",
			}),
		),
	);
	const err = await Effect.runPromise(
		Effect.flip(client.downloadBaseZip(TARGET, PULL)),
	);
	failMock.mock.restore();

	assert.deepEqual([base, head, err], [bytes, bytes, new Error("Bad Gateway")]);
});

const recordAndRespond =
	(
		calls: string[],
		body: object,
		status: number,
	): ((input: URL | string) => Promise<Response>) =>
	(input: URL | string): Promise<Response> => {
		calls.push(`${input}`);
		return Promise.resolve(jsonResponse(body, status));
	};

it("uploads ledger attachment, creates comment threads, and casts reviewer vote", async () => {
	const calls: string[] = [];
	const mocked = mock.method(
		globalThis,
		"fetch",
		recordAndRespond(calls, { vote: -10 }, HTTP_OK),
	);
	mocked.mock.mockImplementationOnce(
		recordAndRespond(calls, { id: 1, author: { id: "bot-1" } }, HTTP_ACCEPTED),
		0,
	);
	mocked.mock.mockImplementationOnce(
		recordAndRespond(calls, { id: 10 }, HTTP_OK),
		1,
	);
	const result = await Effect.runPromise(
		AzureClient.create({}).submitReview(TARGET, SUBMISSION),
	);
	mocked.mock.restore();

	assert.deepEqual([result, calls], [{ vote: -10 }, EXPECTED_SUBMIT_URLS]);
});

it("accepts 201 Created attachments and fails submitReview on unexpected attachment status", async () => {
	const client = AzureClient.create({});
	const okMock = mock.method(globalThis, "fetch", () =>
		Promise.resolve(
			jsonResponse({ id: 1, author: { id: "bot-1" } }, HTTP_CREATED),
		),
	);
	const created = await Effect.runPromise(
		client.submitReview(TARGET, SUBMISSION),
	);
	okMock.mock.restore();

	const failMock = mock.method(globalThis, "fetch", () =>
		Promise.resolve(jsonResponse({ message: "denied" }, HTTP_SERVER_ERROR)),
	);
	const err = await Effect.runPromise(
		Effect.flip(client.submitReview(TARGET, SUBMISSION)),
	);
	failMock.mock.restore();

	assert.deepEqual(
		[created, err],
		[
			{ id: 1, author: { id: "bot-1" } },
			new Error(`Azure DevOps HTTP ${HTTP_SERVER_ERROR}`),
		],
	);
});
