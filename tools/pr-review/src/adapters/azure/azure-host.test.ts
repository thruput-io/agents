import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test as it } from "node:test";
import { Effect } from "effect";
import { strToU8, unzipSync, zipSync } from "fflate";
import { HostError, Refused } from "../../domain/errors.ts";
import type { NotReviewable } from "../../domain/index.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import type {
	Attachment,
	GitPullRequest,
	GitPullRequestCommentThread,
} from "../../generated/adapters/azure/client.g.ts";
import { type AzureClient, createAzureClient } from "./azure-client.ts";
import { AzureHost } from "./azure-host.ts";
import { checkOk, type GeneratedAzureApi } from "./azure-http.ts";
import { AzureToken } from "./azure-token.ts";

const HTTP_OK = 200;
const HTTP_NON_AUTHORITATIVE = 203;

const prUrl = TargetUrl.of(
	"https://dev.azure.com/org/proj/_git/repo/pullrequest/42",
);

const samplePr: GitPullRequest = {
	status: "active",
	mergeStatus: "succeeded",
	lastMergeTargetCommit: { commitId: "base111" },
	lastMergeSourceCommit: { commitId: "head222" },
};

const clientWith = (overrides: Partial<AzureClient> = {}): AzureClient => ({
	getPull: (): Effect.Effect<GitPullRequest, Error> => Effect.succeed(samplePr),
	downloadZipball: (): Effect.Effect<Uint8Array, Error> =>
		Effect.succeed(zipSync({ "src/a.cs": strToU8("class A {}") })),
	createThread: (): Effect.Effect<GitPullRequestCommentThread, Error> =>
		Effect.succeed({ id: 1 }),
	createAttachment: (): Effect.Effect<Attachment, Error> =>
		Effect.succeed({
			author: { id: "rev-1" },
			displayName: "ledger.txt",
			url: "https://ado/ledger.txt",
		}),
	castVote: (): Effect.Effect<void, Error> => Effect.void,
	...overrides,
});

const failureOf = (overrides: Partial<AzureClient>): Promise<NotReviewable> =>
	Effect.runPromise(
		Effect.flip(AzureHost.create(clientWith(overrides)).getChange(prUrl)),
	);

it("getChange fetches base and head zipballs for an active Azure PR", async () => {
	const host = AzureHost.create(clientWith());

	const packaged = await Effect.runPromise(host.getChange(prUrl));
	const [returnedUrl, base, head] = await Effect.runPromise(
		packaged.readArchives(),
	);

	assert.deepEqual(
		[
			returnedUrl,
			base.readBytes((b) => Object.keys(unzipSync(b))),
			head.readBytes((b) => Object.keys(unzipSync(b))),
		],
		[prUrl, ["src/a.cs"], ["src/a.cs"]],
	);
});

it("getChange rejects conflicted, completed, and failing PRs", async () => {
	const results = await Promise.all([
		failureOf({
			getPull: () => Effect.succeed({ ...samplePr, status: "completed" }),
		}),
		failureOf({
			getPull: () => Effect.succeed({ ...samplePr, mergeStatus: "conflicts" }),
		}),
		failureOf({ getPull: () => Effect.fail(new Error("boom")) }),
	]);

	assert.deepEqual(results, [
		Refused,
		Refused,
		HostError.fromCause(new Error("boom")),
	]);
});

const unused = (): Promise<never> => Promise.reject(new Error("unused"));

const unusedApi: GeneratedAzureApi = {
	pullRequestsGetPullRequest: unused,
	itemsList: unused,
	pullRequestThreadsCreate: unused,
	pullRequestAttachmentsCreate: unused,
	pullRequestReviewersCreatePullRequestReviewer: unused,
};

it("createAzureClient downloads zipball via generated itemsList endpoint", async () => {
	const rawZip = zipSync({ "src/a.cs": strToU8("class A {}") });
	const seen: (string | undefined)[] = [];
	const okClient = createAzureClient(AzureToken.from(""), {
		...unusedApi,
		itemsList: (
			...args: Parameters<GeneratedAzureApi["itemsList"]>
		): ReturnType<GeneratedAzureApi["itemsList"]> => {
			seen.push(args[3].$format);
			return Promise.resolve({
				status: HTTP_OK,
				data: new Blob([Buffer.from(rawZip)]),
				headers: new Headers(),
			});
		},
	});

	const packaged = await Effect.runPromise(
		AzureHost.create({
			...clientWith(),
			downloadZipball: okClient.downloadZipball,
		}).getChange(prUrl),
	);
	const [, base] = await Effect.runPromise(packaged.readArchives());

	assert.deepEqual(
		[seen[0], base.readBytes((b) => Object.keys(unzipSync(b)))],
		["zip", ["src/a.cs"]],
	);
});

it("checkOk rejects HTTP 203 sign-in pages", async () => {
	const signInFail = await Effect.runPromise(
		Effect.flip(
			checkOk(() => Promise.resolve({ status: HTTP_NON_AUTHORITATIVE })),
		),
	);

	assert.equal(signInFail instanceof Error, true);
});
