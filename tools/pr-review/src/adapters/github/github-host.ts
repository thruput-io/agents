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

const checkGitHubUrl = (
	url: TargetUrl,
): Effect.Effect<TargetUrl, UnknownFormat> =>
	encodeAddress(url).pipe(Effect.as(url));

class GitHubHost implements Host {
	private readonly client: GitHubClient;

	private constructor(client: GitHubClient) {
		this.client = client;
		Object.freeze(this);
	}

	static create(client: GitHubClient): GitHubHost {
		return new GitHubHost(client);
	}

	readonly canHandle = checkGitHubUrl;

	getChange(url: TargetUrl): Effect.Effect<PackagedChange, NotReviewable> {
		return encodeAddress(url).pipe(
			Effect.flatMap(([owner, repo, num]) =>
				decodeChange(
					url,
					this.client.getPull([owner, repo, num]),
					([baseSha, headSha]) =>
						Effect.all(
							[
								this.client.downloadZipball([owner, repo], baseSha),
								this.client.downloadZipball([owner, repo], headSha),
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
		const posted = encodeAddress(url).pipe(
			Effect.flatMap((coords) =>
				this.client.getPull(coords).pipe(
					Effect.flatMap((pr) => encodeReview(pr, verdicts)),
					Effect.flatMap((body) => this.client.createReview(coords, body)),
				),
			),
		);
		return decodeReview(posted, verdicts);
	}
}

export { GitHubHost };
