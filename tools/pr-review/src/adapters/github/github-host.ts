import { env } from "node:process";
import { Effect } from "effect";
import {
	checkReviewable,
	encode,
	type GitHubTarget,
	hostFailure,
	packageChange,
} from "../../codecs/adapters/github-address.ts";
import type {
	Host,
	HostError,
	NotReviewable,
	PackagedChange,
	TargetUrl,
	UnknownFormat,
	Verdict,
} from "../../domain/index.ts";
import type { GitHubClient } from "./github-client.ts";
import { encodeSubmission } from "./github-review.ts";

const GITHUB_API_URL_KEY = "GITHUB_API_URL";

const configuredApiUrl = (): string | undefined => env[GITHUB_API_URL_KEY];

const canHandleGitHub = (
	url: TargetUrl,
): Effect.Effect<TargetUrl, UnknownFormat> =>
	encode(url, configuredApiUrl()).pipe(Effect.map((): TargetUrl => url));

class GitHubHost implements Host {
	private readonly client: GitHubClient;

	private constructor(client: GitHubClient) {
		this.client = client;
		Object.freeze(this);
	}

	static create(client: GitHubClient): GitHubHost {
		return new GitHubHost(client);
	}

	readonly canHandle = canHandleGitHub;

	getChange(url: TargetUrl): Effect.Effect<PackagedChange, NotReviewable> {
		return encode(url, configuredApiUrl()).pipe(
			Effect.flatMap((target: GitHubTarget) => this.resolvePull(url, target)),
		);
	}

	postReport(
		url: TargetUrl,
		verdicts: readonly Verdict[],
	): Effect.Effect<readonly Verdict[], HostError> {
		return encode(url, configuredApiUrl()).pipe(
			Effect.mapError(hostFailure),
			Effect.flatMap((target: GitHubTarget) =>
				Effect.tryPromise({
					try: async (): Promise<readonly Verdict[]> => {
						const pr = await this.client.getPull(target);
						await this.client.createReview(
							target,
							encodeSubmission(pr.headSha, verdicts),
						);
						return verdicts;
					},
					catch: hostFailure,
				}),
			),
		);
	}

	private resolvePull(
		url: TargetUrl,
		target: GitHubTarget,
	): Effect.Effect<PackagedChange, NotReviewable> {
		return Effect.tryPromise({
			try: () =>
				Promise.all([
					this.client.getPull(target),
					this.client.listReviews(target),
				]),
			catch: hostFailure,
		}).pipe(
			Effect.flatMap(([pr, reviews]) => checkReviewable(pr, reviews)),
			Effect.map(([baseSha, headSha]) =>
				packageChange(url, () =>
					Promise.all([
						this.client.downloadZipball(target, baseSha),
						this.client.downloadZipball(target, headSha),
					]),
				),
			),
		);
	}
}

export { GitHubHost };
