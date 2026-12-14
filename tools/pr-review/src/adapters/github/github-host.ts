import { env } from "node:process";
import { Effect } from "effect";
import {
	decode as decodeChange,
	encode as encodeAddress,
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
	encodeAddress(url, configuredApiUrl()).pipe(Effect.map((): TargetUrl => url));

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
		return encodeAddress(url, configuredApiUrl()).pipe(
			Effect.flatMap((coords) =>
				decodeChange(
					url,
					Effect.all(
						[this.client.getPull(coords), this.client.listReviews(coords)],
						{ concurrency: "unbounded" },
					),
					([baseSha, headSha]) =>
						Effect.all(
							[
								this.client.downloadZipball([coords[0], coords[1]], baseSha),
								this.client.downloadZipball([coords[0], coords[1]], headSha),
							],
							{ concurrency: "unbounded" },
						),
				),
			),
		);
	}

	postReport(
		url: TargetUrl,
		verdicts: readonly Verdict[],
	): Effect.Effect<readonly Verdict[], HostError> {
		return decodeReview(
			encodeAddress(url, configuredApiUrl()).pipe(
				Effect.flatMap((coords) =>
					this.client.getPull(coords).pipe(
						Effect.flatMap((pr) => encodeReview(pr, verdicts)),
						Effect.flatMap((body) => this.client.createReview(coords, body)),
					),
				),
			),
			verdicts,
		);
	}
}

export { GitHubHost };
