import { Effect } from "effect";
import {
	decode as decodeChange,
	encode as encodeAddress,
} from "../../codecs/adapters/azure-address.ts";
import {
	decode as decodeReview,
	encode as encodeReview,
} from "../../codecs/adapters/azure-review.ts";
import type {
	Host,
	HostError,
	NotReviewable,
	PackagedChange,
	TargetUrl,
	UnknownFormat,
	Verdict,
} from "../../domain/index.ts";
import type {
	GitPullRequestCommentThread,
	IdentityRefWithVote,
} from "../../generated/adapters/azure/client.g.ts";
import type { AzureClient } from "./azure-client.ts";
import { formatAzureLedger, formatAzureSummary } from "./azure-ledger.ts";

type AzureCoords = readonly [string, string, string, number];

const canHandleAzure = (
	url: TargetUrl,
): Effect.Effect<TargetUrl, UnknownFormat> =>
	encodeAddress(url).pipe(Effect.map((): TargetUrl => url));

class AzureHost implements Host {
	private readonly client: AzureClient;

	private constructor(client: AzureClient) {
		this.client = client;
		Object.freeze(this);
	}

	static create(client: AzureClient): AzureHost {
		return new AzureHost(client);
	}

	readonly canHandle = canHandleAzure;

	getChange(url: TargetUrl): Effect.Effect<PackagedChange, NotReviewable> {
		return encodeAddress(url).pipe(
			Effect.flatMap((coords) =>
				decodeChange(url, this.client.getPull(coords), (refs) =>
					this.loadPair(coords, refs),
				),
			),
		);
	}

	private loadPair(
		coords: AzureCoords,
		[baseSha, headSha]: readonly [string, string],
	): Effect.Effect<readonly [Uint8Array, Uint8Array], Error> {
		return Effect.all(
			[
				this.client.downloadZipball(coords, baseSha),
				this.client.downloadZipball(coords, headSha),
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
				Effect.flatMap((coords) => this.submitReview(coords, verdicts)),
			),
			verdicts,
		);
	}

	private postThreadsAndVote(
		coords: AzureCoords,
		threads: readonly GitPullRequestCommentThread[],
		[reviewerId, vote]: readonly [string, IdentityRefWithVote],
	): Effect.Effect<readonly GitPullRequestCommentThread[], Error> {
		return Effect.all(
			threads.map((thread) => this.client.createThread(coords, thread)),
			{ concurrency: "unbounded" },
		).pipe(
			Effect.flatMap((created) =>
				this.client.castVote(coords, reviewerId, vote).pipe(Effect.as(created)),
			),
		);
	}

	private submitReview(
		coords: AzureCoords,
		verdicts: readonly Verdict[],
	): Effect.Effect<readonly GitPullRequestCommentThread[], Error | HostError> {
		return this.client.getPull(coords).pipe(
			Effect.flatMap((pr) => encodeReview(pr, verdicts)),
			Effect.flatMap(([headSha, inlineThreads, finalize, vote]) => {
				const buildSummary = (link: readonly [string, string]): string =>
					formatAzureSummary(headSha, verdicts, link);
				return this.client
					.createAttachment(coords, formatAzureLedger(headSha, verdicts))
					.pipe(
						Effect.flatMap((att) => finalize(att, buildSummary)),
						Effect.flatMap(([reviewerId, summaryThread]) =>
							this.postThreadsAndVote(
								coords,
								[...inlineThreads, summaryThread],
								[reviewerId, vote],
							),
						),
					);
			}),
		);
	}
}

export { AzureHost };
