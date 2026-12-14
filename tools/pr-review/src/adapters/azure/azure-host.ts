import { env } from "node:process";
import { Effect } from "effect";
import {
	type AzureTarget,
	checkReviewable,
	encode,
	hostFailure,
	packageChange,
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

const AZURE_API_URL_KEY = "AZURE_DEVOPS_API_URL";

const configuredApiUrl = (): string | undefined => env[AZURE_API_URL_KEY];

const canHandleAzure = (
	url: TargetUrl,
): Effect.Effect<TargetUrl, UnknownFormat> =>
	encode(url, configuredApiUrl()).pipe(Effect.map((): TargetUrl => url));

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
		return encode(url, configuredApiUrl()).pipe(
			Effect.flatMap((target: AzureTarget) => this.resolvePull(url, target)),
		);
	}

	postReport(
		url: TargetUrl,
		verdicts: readonly Verdict[],
	): Effect.Effect<readonly Verdict[], HostError> {
		return decodeReview(
			encode(url, configuredApiUrl()).pipe(
				Effect.flatMap((target: AzureTarget) =>
					this.submitReview(target, verdicts),
				),
			),
			verdicts,
		);
	}

	private submitReview(
		target: AzureTarget,
		verdicts: readonly Verdict[],
	): Effect.Effect<readonly CreatedThread[], Error | HostError> {
		return Effect.all(
			[this.client.getPull(target), this.client.getConnectionData(target)],
			{ concurrency: "unbounded" },
		).pipe(
			Effect.flatMap(([pr, connection]) =>
				encodeReview([pr, connection], verdicts),
			),
			Effect.flatMap(([reviewerId, threads, vote]) =>
				Effect.all(
					threads.map((thread) => this.client.createThread(target, thread)),
					{ concurrency: "unbounded" },
				).pipe(
					Effect.flatMap((created) =>
						this.client
							.castVote(target, reviewerId, vote)
							.pipe(Effect.as(created)),
					),
				),
			),
		);
	}

	private resolvePull(
		url: TargetUrl,
		target: AzureTarget,
	): Effect.Effect<PackagedChange, NotReviewable> {
		return Effect.all(
			[this.client.getPull(target), this.client.listThreads(target)],
			{ concurrency: "unbounded" },
		).pipe(
			Effect.mapError(hostFailure),
			Effect.flatMap(([pr, threads]) => checkReviewable(pr, threads)),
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

export { AzureHost };
