import type { ServerResponse } from "node:http";
import { join } from "node:path";
import {
	type GitPullRequest,
	getPullRequestAttachmentsCreateResponseMock,
	getPullRequestReviewersCreatePullRequestReviewerResponseMock,
	getPullRequestsGetPullRequestResponseMock,
	getPullRequestThreadsCreateResponseMock,
} from "./generated/azure-mocks.ts";
import { fixtureMetadata, zipTreeFromGit } from "./git-fixture.ts";

const HTTP_OK = 200;
const HTTP_CREATED = 201;
const NOT_FOUND = 404;
const ADO_PR =
	/^\/[^/]+\/[^/]+\/_apis\/git\/repositories\/[^/]+\/pullrequests\/(?<id>\d+)$/u;
const ADO_ITEMS = /^\/[^/]+\/[^/]+\/_apis\/git\/repositories\/[^/]+\/items$/u;
const ADO_ATTACHMENTS =
	/^\/[^/]+\/[^/]+\/_apis\/git\/repositories\/[^/]+\/pullrequests\/\d+\/attachments\/(?<name>[^/]+)$/iu;
const ADO_THREADS =
	/^\/[^/]+\/[^/]+\/_apis\/git\/repositories\/[^/]+\/pullrequests\/\d+\/threads$/iu;
const ADO_REVIEWERS =
	/^\/[^/]+\/[^/]+\/_apis\/git\/repositories\/[^/]+\/pullrequests\/\d+\/reviewers\/[^/]+$/iu;

const buildPulls = (repoDir: string): ReadonlyMap<string, GitPullRequest> => {
	const meta = fixtureMetadata(repoDir);
	const make = (overrides: Partial<GitPullRequest>): GitPullRequest =>
		getPullRequestsGetPullRequestResponseMock({
			title: meta.title,
			status: "active",
			mergeStatus: "succeeded",
			lastMergeTargetCommit: { commitId: meta.baseSha },
			lastMergeSourceCommit: { commitId: meta.headSha },
			...overrides,
		});
	return new Map<string, GitPullRequest>([
		["42", make({ pullRequestId: 42 })],
		["43", make({ pullRequestId: 43, status: "completed" })],
		["44", make({ pullRequestId: 44, mergeStatus: "conflicts" })],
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
	pulls: ReadonlyMap<string, GitPullRequest>,
	id: string,
	response: ServerResponse,
): boolean => {
	const pr = pulls.get(id);
	if (pr === undefined) {
		sendJson(response, NOT_FOUND, { message: "Not Found" });
		return true;
	}
	sendJson(response, HTTP_OK, pr);
	return true;
};

const handlePull = (
	pulls: ReadonlyMap<string, GitPullRequest>,
	pathname: string,
	response: ServerResponse,
): boolean => {
	const groups = ADO_PR.exec(pathname)?.groups;
	if (groups === undefined) {
		return false;
	}
	const { id } = groups;
	if (id === undefined) {
		return false;
	}
	return sendPull(pulls, id, response);
};

const handleItems = (
	repoDir: string,
	parsed: URL,
	response: ServerResponse,
): boolean => {
	if (!ADO_ITEMS.test(parsed.pathname)) {
		return false;
	}
	const sha = parsed.searchParams.get("versionDescriptor.version");
	if (sha === null || sha.length === 0) {
		sendJson(response, NOT_FOUND, { message: "Missing version" });
		return true;
	}
	const bytes = zipTreeFromGit(repoDir, sha, "");
	response
		.writeHead(HTTP_OK, { "content-type": "application/octet-stream" })
		.end(bytes);
	return true;
};

const handlePost = (pathname: string, response: ServerResponse): boolean => {
	const groups = ADO_ATTACHMENTS.exec(pathname)?.groups;
	if (groups !== undefined) {
		const { name } = groups;
		if (name !== undefined) {
			sendJson(
				response,
				HTTP_CREATED,
				getPullRequestAttachmentsCreateResponseMock({
					displayName: name,
					author: { id: "reviewer-1" },
					url: `https://dev.azure.com/org/proj/_apis/git/attachments/${name}`,
				}),
			);
			return true;
		}
	}
	if (ADO_THREADS.test(pathname)) {
		sendJson(response, HTTP_OK, getPullRequestThreadsCreateResponseMock());
		return true;
	}
	return false;
};

const createAzureHandler = (
	servedRoot: string,
): ((
	method: string | undefined,
	parsed: URL,
	response: ServerResponse,
) => boolean) => {
	const repoDir = join(servedRoot, "first-review.git");
	const pulls = buildPulls(repoDir);

	return (
		method: string | undefined,
		parsed: URL,
		response: ServerResponse,
	): boolean => {
		if (method === "GET") {
			return (
				handlePull(pulls, parsed.pathname, response) ||
				handleItems(repoDir, parsed, response)
			);
		}
		if (method === "POST") {
			return handlePost(parsed.pathname, response);
		}
		if (method === "PUT" && ADO_REVIEWERS.test(parsed.pathname)) {
			sendJson(
				response,
				HTTP_OK,
				getPullRequestReviewersCreatePullRequestReviewerResponseMock(),
			);
			return true;
		}
		return false;
	};
};

export { createAzureHandler };
