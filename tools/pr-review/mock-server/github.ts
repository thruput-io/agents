import type { ServerResponse } from "node:http";
import { join } from "node:path";
import type { PullRequest } from "./generated/github-mocks.ts";
import { fixtureMetadata, zipTreeFromGit } from "./git-fixture.ts";
import { HTTP_OK, sendFromMap, sendJson } from "./http.ts";

const HTTP_FOUND = 302;
const SHORT_SHA_LEN = 7;
const PULL_PATH = /^\/repos\/[^/]+\/[^/]+\/pulls\/(?<num>\d+)$/u;
const ZIP_PATH = /^\/repos\/[^/]+\/[^/]+\/zipball\/(?<sha>[0-9a-f]+)$/u;
const CODELOAD_PATH = /^\/codeload\/(?<sha>[0-9a-f]+)\.zip$/u;
const REVIEWS_PATH = /^\/repos\/[^/]+\/[^/]+\/pulls\/(?<num>\d+)\/reviews$/u;
const MERGEABLE_STATE_KEY = "mergeable_state";
const CHANGED_FILES_KEY = "changed_files";

type MockPullRequest = Pick<
	PullRequest,
	| "number"
	| "state"
	| "title"
	| "commits"
	| "mergeable_state"
	| "changed_files"
	| "additions"
	| "deletions"
> & {
	readonly base: Pick<PullRequest["base"], "sha" | "ref">;
	readonly head: Pick<PullRequest["head"], "sha" | "ref">;
};

const buildPulls = (repoDir: string): ReadonlyMap<string, MockPullRequest> => {
	const meta = fixtureMetadata(repoDir);
	const withRefs = (overrides: Partial<MockPullRequest>): MockPullRequest => ({
		number: 65,
		state: "open",
		title: meta.title,
		commits: meta.commits,
		[MERGEABLE_STATE_KEY]: "clean",
		[CHANGED_FILES_KEY]: meta.changedFiles,
		additions: meta.additions,
		deletions: meta.deletions,
		base: { sha: meta.baseSha, ref: "main" },
		head: { sha: meta.headSha, ref: "first-review" },
		...overrides,
	});
	return new Map<string, MockPullRequest>([
		["65", withRefs({ number: 65 })],
		["66", withRefs({ number: 66, state: "closed" })],
		["67", withRefs({ number: 67, [MERGEABLE_STATE_KEY]: "dirty" })],
		["68", withRefs({ number: 68, [CHANGED_FILES_KEY]: 150 })],
	]);
};

const handlePull = (
	pulls: ReadonlyMap<string, MockPullRequest>,
	pathname: string,
	response: ServerResponse,
): boolean => {
	const groups = PULL_PATH.exec(pathname)?.groups;
	if (groups === undefined) {
		return false;
	}
	const { num } = groups;
	if (num === undefined) {
		return false;
	}
	return sendFromMap(pulls, num, response);
};

const handleZipRedirect = (
	port: number,
	pathname: string,
	response: ServerResponse,
): boolean => {
	const groups = ZIP_PATH.exec(pathname)?.groups;
	if (groups === undefined) {
		return false;
	}
	const { sha } = groups;
	if (sha === undefined) {
		return false;
	}
	response
		.writeHead(HTTP_FOUND, {
			location: `http://127.0.0.1:${port}/codeload/${sha}.zip`,
		})
		.end();
	return true;
};

const handleCodeload = (
	repoDir: string,
	pathname: string,
	response: ServerResponse,
): boolean => {
	const groups = CODELOAD_PATH.exec(pathname)?.groups;
	if (groups === undefined) {
		return false;
	}
	const { sha } = groups;
	if (sha === undefined) {
		return false;
	}
	const bytes = zipTreeFromGit(
		repoDir,
		sha,
		`org-repo-${sha.slice(0, SHORT_SHA_LEN)}`,
	);
	response.writeHead(HTTP_OK, { "content-type": "application/zip" }).end(bytes);
	return true;
};

type RouteHandler = (
	method: string | undefined,
	pathname: string,
	response: ServerResponse,
) => boolean;

const handlePost = (pathname: string, response: ServerResponse): boolean => {
	if (REVIEWS_PATH.test(pathname)) {
		sendJson(response, HTTP_OK, { id: 1, state: "CHANGES_REQUESTED" });
		return true;
	}
	if (pathname === "/graphql") {
		sendJson(response, HTTP_OK, {
			data: {
				viewer: { login: "review-bot" },
				repository: {
					pullRequest: {
						author: { login: "octocat" },
						reviews: { nodes: [] },
						reviewThreads: { nodes: [] },
					},
				},
			},
		});
		return true;
	}
	return false;
};

const createGitHubHandler = (
	servedRoot: string,
	port: number,
): RouteHandler => {
	const repoDir = join(servedRoot, "first-review.git");
	const pulls = buildPulls(repoDir);

	return (
		method: string | undefined,
		pathname: string,
		response: ServerResponse,
	): boolean => {
		if (method === "GET") {
			return (
				handlePull(pulls, pathname, response) ||
				handleZipRedirect(port, pathname, response) ||
				handleCodeload(repoDir, pathname, response)
			);
		}
		if (method === "POST") {
			return handlePost(pathname, response);
		}
		return false;
	};
};

export { createGitHubHandler };
