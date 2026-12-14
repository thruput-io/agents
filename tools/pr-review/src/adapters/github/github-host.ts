import { env } from "node:process";
import { Effect } from "effect";
import {
	checkReviewable,
	encode,
	type GitHubTarget,
	hostFailure,
	packageChange,
} from "../../codecs/adapters/github-address.ts";
import {
	decode as decodeReview,
	encode as encodeReview,
} from "../../codecs/adapters/github-review.ts";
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
		return decodeReview(
			encode(url, configuredApiUrl()).pipe(
				Effect.flatMap((target: GitHubTarget) =>
					this.client.getPull(target).pipe(
						Effect.flatMap((pr) => encodeReview(pr, verdicts)),
						Effect.flatMap((body) => this.client.createReview(target, body)),
					),
				),
			),
			verdicts,
		);
	}

	private resolvePull(
		url: TargetUrl,
		target: GitHubTarget,
	): Effect.Effect<PackagedChange, NotReviewable> {
		return Effect.all(
			[this.client.getPull(target), this.client.listReviews(target)],
			{ concurrency: "unbounded" },
		).pipe(
			Effect.mapError(hostFailure),
			Effect.flatMap(([pr, reviews]) => checkReviewable(pr, reviews)),
			Effect.map(([baseSha, headSha]) =>
				packageChange(url, () =>
					Effect.all(
						[
							this.client.downloadZipball(target, baseSha),
							this.client.downloadZipball(target, headSha),
						],
						{ concurrency: "unbounded" },
					),
				),
			),
		);
	}
}

export { GitHubHost };
