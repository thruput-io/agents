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
import type { PullRequest } from "../../generated/adapters/github/client.g.ts";
import type { GitHubClient } from "./github-client.ts";

const canHandleGitHub = (
	url: TargetUrl,
): Effect.Effect<TargetUrl, UnknownFormat> =>
	encodeAddress(url).pipe(Effect.map((): TargetUrl => url));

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
		return encodeAddress(url).pipe(
			Effect.flatMap((coords) =>
				decodeChange(url, this.client.getPull(coords), (refs) =>
					this.loadPair([coords[0], coords[1]], refs),
				),
			),
		);
	}

	private loadPair(
		repo: readonly [string, string],
		[baseSha, headSha]: readonly [
			PullRequest["base"]["sha"],
			PullRequest["head"]["sha"],
		],
	): Effect.Effect<readonly [Uint8Array, Uint8Array], Error> {
		return Effect.all(
			[
				this.client.downloadZipball(repo, baseSha),
				this.client.downloadZipball(repo, headSha),
			],
			{ concurrency: "unbounded" },
		);
	}

	postReport(
		url: TargetUrl,
		verdicts: readonly Verdict[],
	): Effect.Effect<readonly Verdict[], HostError> {
		return decodeReview(
			encodeAddress(url).pipe(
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
