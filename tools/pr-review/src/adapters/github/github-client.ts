import { env } from "node:process";
import { unzipSync, zipSync } from "fflate";
import type {
	GitHubTarget,
	PullSnapshot,
	ReviewEntry,
} from "../../codecs/adapters/github-address.ts";
import {
	type CreatedReviewOutput,
	type CreateReviewBody,
	PullsCreateReviewBody,
	PullsCreateReviewResponse,
	PullsGetResponse,
	PullsListReviewsResponse,
} from "../../generated/adapters/github/github.g.ts";

interface GitHubClient {
	readonly getPull: (target: GitHubTarget) => Promise<PullSnapshot>;
	readonly listReviews: (
		target: GitHubTarget,
	) => Promise<readonly ReviewEntry[]>;
	readonly downloadZipball: (
		target: GitHubTarget,
		ref: string,
	) => Promise<Uint8Array>;
	readonly createReview: (
		target: GitHubTarget,
		body: CreateReviewBody,
	) => Promise<CreatedReviewOutput>;
}

type Fetcher = typeof globalThis.fetch;

const GH_TOKEN_KEY = "GH_TOKEN";

const headersFor = (): Record<string, string> => {
	const base: Record<string, string> = {
		accept: "application/vnd.github+json",
		"x-github-api-version": "2022-11-28",
		"user-agent": "thruput-review-tool",
	};
	const token = env[GH_TOKEN_KEY];

	if (token !== undefined && token.length > 0) {
		return { ...base, authorization: `Bearer ${token}` };
	}

	return base;
};

const relativeName = (name: string): string => {
	const slash = name.indexOf("/");

	if (slash >= 0) {
		return name.slice(slash + 1);
	}

	return name;
};

const stripTopDirectory = (zipBytes: Uint8Array): Uint8Array => {
	const entries = Object.entries(unzipSync(zipBytes));
	const stripped: Record<string, Uint8Array> = {};

	for (const [name, content] of entries) {
		const relative = relativeName(name);

		if (relative.length > 0 && !relative.endsWith("/")) {
			stripped[relative] = content;
		}
	}

	return zipSync(stripped);
};

const ensureOk = (response: Response): Response => {
	if (!response.ok) {
		throw new Error(`GitHub HTTP ${response.status}`);
	}

	return response;
};

const fetchPull = async (
	fetcher: Fetcher,
	target: GitHubTarget,
): Promise<PullSnapshot> => {
	const res = ensureOk(
		await fetcher(target.pullRequest(), { headers: headersFor() }),
	);
	const wire = PullsGetResponse.decode(JSON.parse(await res.text()));

	return {
		state: wire.state,
		mergeableState: wire.mergeable_state ?? "",
		changedFiles: wire.changed_files,
		additions: wire.additions,
		deletions: wire.deletions,
		baseSha: wire.base.sha,
		headSha: wire.head.sha,
	};
};

const fetchReviews = async (
	fetcher: Fetcher,
	target: GitHubTarget,
): Promise<readonly ReviewEntry[]> => {
	const res = ensureOk(
		await fetcher(target.reportUrl(), { headers: headersFor() }),
	);
	const wire = PullsListReviewsResponse.decode(JSON.parse(await res.text()));

	return wire.map((entry) => ({
		state: entry.state,
		commitId: entry.commit_id ?? "",
		body: entry.body,
	}));
};

const fetchZipball = async (
	fetcher: Fetcher,
	target: GitHubTarget,
	ref: string,
): Promise<Uint8Array> => {
	const res = ensureOk(
		await fetcher(target.zipballUrl(ref), { headers: headersFor() }),
	);

	return stripTopDirectory(new Uint8Array(await res.arrayBuffer()));
};

const postReview = async (
	fetcher: Fetcher,
	target: GitHubTarget,
	body: CreateReviewBody,
): Promise<CreatedReviewOutput> => {
	const res = ensureOk(
		await fetcher(target.reportUrl(), {
			method: "POST",
			headers: { ...headersFor(), "content-type": "application/json" },
			body: JSON.stringify(PullsCreateReviewBody.encode(body)),
		}),
	);

	return PullsCreateReviewResponse.decode(JSON.parse(await res.text()));
};

const createGitHubClient = (
	fetcher: Fetcher = globalThis.fetch,
): GitHubClient => ({
	getPull: (target: GitHubTarget): Promise<PullSnapshot> =>
		fetchPull(fetcher, target),
	listReviews: (target: GitHubTarget): Promise<readonly ReviewEntry[]> =>
		fetchReviews(fetcher, target),
	downloadZipball: (target: GitHubTarget, ref: string): Promise<Uint8Array> =>
		fetchZipball(fetcher, target, ref),
	createReview: (
		target: GitHubTarget,
		body: CreateReviewBody,
	): Promise<CreatedReviewOutput> => postReview(fetcher, target, body),
});

export type { GitHubClient };
export { createGitHubClient };
