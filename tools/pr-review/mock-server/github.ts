import type { ServerResponse } from "node:http";
import { join } from "node:path";
import {
	getPullsCreateReviewResponseMock,
	getPullsGetResponseMock,
	type PullRequest,
} from "./generated/github-mocks.ts";
import { fixtureMetadata, zipTreeFromGit } from "./git-fixture.ts";

const HTTP_OK = 200;
const HTTP_FOUND = 302;
const NOT_FOUND = 404;
const SHORT_SHA_LEN = 7;
const PULL_PATH = /^\/repos\/[^/]+\/[^/]+\/pulls\/(?<num>\d+)$/u;
const ZIP_PATH = /^\/repos\/[^/]+\/[^/]+\/zipball\/(?<sha>[0-9a-f]+)$/u;
const CODELOAD_PATH = /^\/codeload\/(?<sha>[0-9a-f]+)\.zip$/u;
const REVIEWS_PATH = /^\/repos\/[^/]+\/[^/]+\/pulls\/(?<num>\d+)\/reviews$/u;
const MERGEABLE_STATE_KEY = "mergeable_state";
const CHANGED_FILES_KEY = "changed_files";

const buildPulls = (repoDir: string): ReadonlyMap<string, PullRequest> => {
	const meta = fixtureMetadata(repoDir);
	const basePull = getPullsGetResponseMock({
		state: "open",
		title: meta.title,
		commits: meta.commits,
		[MERGEABLE_STATE_KEY]: "clean",
		[CHANGED_FILES_KEY]: meta.changedFiles,
		additions: meta.additions,
		deletions: meta.deletions,
	});
	const withRefs = (overrides: Partial<PullRequest>): PullRequest => ({
		...basePull,
		...overrides,
		base: { ...basePull.base, sha: meta.baseSha, ref: "main" },
		head: { ...basePull.head, sha: meta.headSha, ref: "first-review" },
	});
	return new Map<string, PullRequest>([
		["65", withRefs({ number: 65 })],
		["66", withRefs({ number: 66, state: "closed" })],
		["67", withRefs({ number: 67, [MERGEABLE_STATE_KEY]: "dirty" })],
		["68", withRefs({ number: 68, [CHANGED_FILES_KEY]: 150 })],
	]);
};

const sendJson = (
	response: ServerResponse,
	status: number,
	body: object,
): void => {
	response
		.writeHead(status, { "content-type": "application/json" })
		.end(JSON.stringify(body));
};

const sendPull = (
	pulls: ReadonlyMap<string, PullRequest>,
	num: string,
	response: ServerResponse,
): boolean => {
	const pr = pulls.get(num);
	if (pr === undefined) {
		sendJson(response, NOT_FOUND, { message: "Not Found" });
		return true;
	}
	sendJson(response, HTTP_OK, pr);
	return true;
};

const handlePull = (
	pulls: ReadonlyMap<string, PullRequest>,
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
	return sendPull(pulls, num, response);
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

const createGitHubHandler = (
	servedRoot: string,
	port: number,
): ((
	method: string | undefined,
	pathname: string,
	response: ServerResponse,
) => boolean) => {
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
		if (method === "POST" && REVIEWS_PATH.test(pathname)) {
			sendJson(
				response,
				HTTP_OK,
				getPullsCreateReviewResponseMock({ state: "CHANGES_REQUESTED" }),
			);
			return true;
		}
		return false;
	};
};

export { createGitHubHandler };
