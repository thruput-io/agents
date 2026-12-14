import { env } from "node:process";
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
import type { CreatedThread } from "../../generated/adapters/azure/client.g.ts";
import type { AzureClient } from "./azure-client.ts";

type AzureCoords = readonly [string, string, string, number];

const AZURE_API_URL_KEY = "AZURE_DEVOPS_API_URL";

const configuredApiUrl = (): string | undefined => env[AZURE_API_URL_KEY];

const canHandleAzure = (
	url: TargetUrl,
): Effect.Effect<TargetUrl, UnknownFormat> =>
	encodeAddress(url, configuredApiUrl()).pipe(Effect.map((): TargetUrl => url));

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
		return encodeAddress(url, configuredApiUrl()).pipe(
			Effect.flatMap((coords) =>
				decodeChange(
					url,
					Effect.all(
						[this.client.getPull(coords), this.client.listThreads(coords)],
						{ concurrency: "unbounded" },
					),
					([baseSha, headSha]) =>
						Effect.all(
							[
								this.client.downloadZipball(coords, baseSha),
								this.client.downloadZipball(coords, headSha),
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
				Effect.flatMap((coords) => this.submitReview(coords, verdicts)),
			),
			verdicts,
		);
	}

	private submitReview(
		coords: AzureCoords,
		verdicts: readonly Verdict[],
	): Effect.Effect<readonly CreatedThread[], Error | HostError> {
		return Effect.all(
			[this.client.getPull(coords), this.client.getConnectionData(coords)],
			{ concurrency: "unbounded" },
		).pipe(
			Effect.flatMap(([pr, connection]) =>
				encodeReview([pr, connection], verdicts),
			),
			Effect.flatMap(([reviewerId, threads, vote]) =>
				Effect.all(
					threads.map((thread) => this.client.createThread(coords, thread)),
					{ concurrency: "unbounded" },
				).pipe(
					Effect.flatMap((created) =>
						this.client
							.castVote(coords, reviewerId, vote)
							.pipe(Effect.as(created)),
					),
				),
			),
		);
	}
}

export { AzureHost };
