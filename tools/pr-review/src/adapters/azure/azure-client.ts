import { Buffer } from "node:buffer";
import { env } from "node:process";
import type { AzureTarget } from "../../codecs/adapters/azure-address.ts";
import type {
	AzurePullSnapshot,
	AzureThreadEntry,
} from "../../codecs/adapters/azure-change.ts";
import {
	ConnectionDataGetResponse,
	type CreatedThreadOutput,
	type CreateThreadBody,
	PullRequestReviewersVoteBody,
	PullRequestsGetResponse,
	PullRequestThreadsCreateBody,
	PullRequestThreadsCreateResponse,
	PullRequestThreadsListResponse,
	type VoteBody,
} from "../../generated/adapters/azure/azure.g.ts";

interface AzureClient {
	readonly getPull: (target: AzureTarget) => Promise<AzurePullSnapshot>;
	readonly listThreads: (
		target: AzureTarget,
	) => Promise<readonly AzureThreadEntry[]>;
	readonly downloadZipball: (
		target: AzureTarget,
		sha: string,
	) => Promise<Uint8Array>;
	readonly createThread: (
		target: AzureTarget,
		body: CreateThreadBody,
	) => Promise<CreatedThreadOutput>;
	readonly getReviewerId: (target: AzureTarget) => Promise<string>;
	readonly castVote: (
		target: AzureTarget,
		reviewerId: string,
		vote: VoteBody,
	) => Promise<void>;
}

type Fetcher = typeof globalThis.fetch;

const ADO_PAT_KEY = "AZURE_DEVOPS_EXT_PAT";
const HTTP_NON_AUTHORITATIVE = 203;

const headersFor = (): Record<string, string> => {
	const base: Record<string, string> = {
		accept: "application/json",
		"user-agent": "thruput-review-tool",
	};
	const pat = env[ADO_PAT_KEY];

	if (pat !== undefined && pat.length > 0) {
		const encoded = Buffer.from(`:${pat}`).toString("base64");
		return { ...base, authorization: `Basic ${encoded}` };
	}

	return base;
};

const ensureOk = (response: Response): Response => {
	if (!response.ok || response.status === HTTP_NON_AUTHORITATIVE) {
		throw new Error(`Azure DevOps HTTP ${response.status}`);
	}

	return response;
};

const fetchPull = async (
	fetcher: Fetcher,
	target: AzureTarget,
): Promise<AzurePullSnapshot> => {
	const res = ensureOk(
		await fetcher(target.pullRequest(), { headers: headersFor() }),
	);
	const wire = PullRequestsGetResponse.decode(JSON.parse(await res.text()));

	return {
		status: wire.status,
		mergeStatus: wire.mergeStatus ?? "",
		baseSha: wire.lastMergeTargetCommit.commitId,
		headSha: wire.lastMergeSourceCommit.commitId,
	};
};

const fetchThreads = async (
	fetcher: Fetcher,
	target: AzureTarget,
): Promise<readonly AzureThreadEntry[]> => {
	const res = ensureOk(
		await fetcher(target.reportUrl(), { headers: headersFor() }),
	);
	const wire = PullRequestThreadsListResponse.decode(
		JSON.parse(await res.text()),
	);

	return wire.value.map((thread) => ({
		deleted: thread.isDeleted === true,
		firstComment: thread.comments[0]?.content ?? "",
	}));
};

const fetchZipball = async (
	fetcher: Fetcher,
	target: AzureTarget,
	sha: string,
): Promise<Uint8Array> => {
	const res = ensureOk(
		await fetcher(target.zipballUrl(sha), { headers: headersFor() }),
	);

	return new Uint8Array(await res.arrayBuffer());
};

const postThread = async (
	fetcher: Fetcher,
	target: AzureTarget,
	body: CreateThreadBody,
): Promise<CreatedThreadOutput> => {
	const res = ensureOk(
		await fetcher(target.reportUrl(), {
			method: "POST",
			headers: { ...headersFor(), "content-type": "application/json" },
			body: JSON.stringify(PullRequestThreadsCreateBody.encode(body)),
		}),
	);

	return PullRequestThreadsCreateResponse.decode(JSON.parse(await res.text()));
};

const fetchReviewerId = async (
	fetcher: Fetcher,
	target: AzureTarget,
): Promise<string> => {
	const res = ensureOk(
		await fetcher(target.connectionDataUrl(), { headers: headersFor() }),
	);
	const wire = ConnectionDataGetResponse.decode(JSON.parse(await res.text()));

	return wire.authenticatedUser.id;
};

const putVote = async (
	fetcher: Fetcher,
	target: AzureTarget,
	[reviewerId, vote]: readonly [string, VoteBody],
): Promise<void> => {
	ensureOk(
		await fetcher(target.voteUrl(reviewerId), {
			method: "PUT",
			headers: { ...headersFor(), "content-type": "application/json" },
			body: JSON.stringify(PullRequestReviewersVoteBody.encode(vote)),
		}),
	);
};

const createAzureClient = (
	fetcher: Fetcher = globalThis.fetch,
): AzureClient => ({
	getPull: (target: AzureTarget): Promise<AzurePullSnapshot> =>
		fetchPull(fetcher, target),
	listThreads: (target: AzureTarget): Promise<readonly AzureThreadEntry[]> =>
		fetchThreads(fetcher, target),
	downloadZipball: (target: AzureTarget, sha: string): Promise<Uint8Array> =>
		fetchZipball(fetcher, target, sha),
	createThread: (
		target: AzureTarget,
		body: CreateThreadBody,
	): Promise<CreatedThreadOutput> => postThread(fetcher, target, body),
	getReviewerId: (target: AzureTarget): Promise<string> =>
		fetchReviewerId(fetcher, target),
	castVote: (
		target: AzureTarget,
		reviewerId: string,
		vote: VoteBody,
	): Promise<void> => putVote(fetcher, target, [reviewerId, vote]),
});

export type { AzureClient };
export { createAzureClient };
