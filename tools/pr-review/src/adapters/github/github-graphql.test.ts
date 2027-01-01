import assert from "node:assert/strict";
import { test as it, mock } from "node:test";
import { Effect } from "effect";
import { HostError } from "../../domain/errors.ts";
import {
	PULL_REQUEST_THREADS_DOCUMENT,
	type PullRequestThreadsQuery,
	type PullRequestThreadsQueryVariables,
} from "../../generated/adapters/github/graphql.ts";
import { HTTP_OK, jsonResponse } from "../shared/host-fetch.test-support.ts";
import { GitHubGraphql } from "./github-graphql.ts";

const VARIABLES: PullRequestThreadsQueryVariables = {
	owner: "thruput-io",
	name: "agents",
	number: 65,
};

const EMPTY_QUERY_DATA: PullRequestThreadsQuery = {
	viewer: { login: "review-bot" },
	repository: {
		pullRequest: {
			author: { login: "octocat" },
			reviews: { nodes: [] },
			reviewThreads: { nodes: [] },
		},
	},
};

const HTTP_SERVER_ERROR = 500;

const fetchWith = async (response: Response): Promise<HostError> => {
	const mocked = mock.method(
		globalThis,
		"fetch",
		(): Promise<Response> => Promise.resolve(response),
	);
	const err = await Effect.runPromise(
		Effect.flip(GitHubGraphql.create({}).fetchThreads(VARIABLES)),
	);
	mocked.mock.restore();
	return err;
};

const captureFetch =
	(
		captured: Array<readonly [string, string, string, string, string]>,
	): ((
		input: string | URL | Request,
		init?: RequestInit,
	) => Promise<Response>) =>
	(input: string | URL | Request, init?: RequestInit): Promise<Response> => {
		const headers = new Headers(init?.headers);
		captured.push([
			`${input}`,
			`${init?.method}`,
			`${headers.get("content-type")}`,
			`${headers.get("authorization")}`,
			`${init?.body}`,
		]);
		return Promise.resolve(jsonResponse({ data: EMPTY_QUERY_DATA }, HTTP_OK));
	};

it("posts PullRequestThreads query to /graphql with headers and returns data", async () => {
	const captured: Array<readonly [string, string, string, string, string]> = [];
	const mocked = mock.method(globalThis, "fetch", captureFetch(captured));
	const client = GitHubGraphql.create({
		headers: new Headers({ authorization: "Bearer test-token" }),
	});
	const result = await Effect.runPromise(client.fetchThreads(VARIABLES));
	mocked.mock.restore();
	const expectedBody = await Response.json({
		query: PULL_REQUEST_THREADS_DOCUMENT,
		variables: VARIABLES,
	}).text();

	assert.deepEqual(
		[Object.isFrozen(client), result, captured],
		[
			true,
			EMPTY_QUERY_DATA,
			[
				[
					"https://api.github.com/graphql",
					"POST",
					"application/json",
					"Bearer test-token",
					expectedBody,
				],
			],
		],
	);
});

it("fails with HostError on non-200 HTTP status, GraphQL errors, or missing data", async () => {
	const httpErr = await fetchWith(
		new Response("boom", { status: HTTP_SERVER_ERROR }),
	);
	const gqlErr = await fetchWith(
		jsonResponse({
			data: EMPTY_QUERY_DATA,
			errors: [{ message: "Bad credentials" }],
		}),
	);
	const missingErr = await fetchWith(jsonResponse({}));

	assert.deepEqual(
		[httpErr, gqlErr, missingErr],
		[
			HostError.fromCause(new Error("GitHub GraphQL HTTP 500")),
			HostError.fromCause(new Error("Bad credentials")),
			HostError.fromCause(new Error("GitHub GraphQL response missing data")),
		],
	);
});

it("priorHeadSha picks latest viewer review with non-empty oid and fails when absent", () => {
	const withPrior: PullRequestThreadsQuery = {
		viewer: { login: "bot" },
		repository: {
			pullRequest: {
				author: { login: "alice" },
				reviews: {
					nodes: [
						{ author: { login: "bot" }, commit: { oid: "sha-old" }, body: "" },
						{ author: { login: "bob" }, commit: { oid: "sha-bob" }, body: "" },
						{ author: { login: "bot" }, commit: { oid: "" }, body: "" },
						{ author: { login: "bot" }, commit: { oid: "sha-new" }, body: "" },
					],
				},
				reviewThreads: { nodes: [] },
			},
		},
	};
	const found = Effect.runSync(GitHubGraphql.priorHeadSha(withPrior));
	const missing = Effect.runSync(
		Effect.flip(GitHubGraphql.priorHeadSha(EMPTY_QUERY_DATA)),
	);

	assert.deepEqual([found, missing.message], ["sha-new", "No prior review"]);
});
