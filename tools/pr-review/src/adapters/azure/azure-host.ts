import { env } from "node:process";
import { Effect } from "effect";
import {
	type AzureTarget,
	encode,
} from "../../codecs/adapters/azure-address.ts";
import {
	checkReviewable,
	hostFailure,
	packageChange,
} from "../../codecs/adapters/azure-change.ts";
import type {
	Host,
	HostError,
	NotReviewable,
	PackagedChange,
	TargetUrl,
	UnknownFormat,
	Verdict,
} from "../../domain/index.ts";
import type { AzureClient } from "./azure-client.ts";
import { encodeReviewPlan } from "./azure-review.ts";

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
		return encode(url, configuredApiUrl()).pipe(
			Effect.mapError(hostFailure),
			Effect.flatMap((target: AzureTarget) =>
				this.submitReview(target, verdicts),
			),
		);
	}

	private submitReview(
		target: AzureTarget,
		verdicts: readonly Verdict[],
	): Effect.Effect<readonly Verdict[], HostError> {
		return Effect.all(
			[this.client.getPull(target), this.client.getReviewerId(target)],
			{ concurrency: "unbounded" },
		).pipe(
			Effect.flatMap(([pr, reviewerId]) => {
				const plan = encodeReviewPlan(pr.headSha, verdicts);
				const threadEffects = [
					...plan.inlineThreads.map((t) => this.client.createThread(target, t)),
					this.client.createThread(target, plan.summaryThread),
				];

				return Effect.all(threadEffects, { concurrency: "unbounded" }).pipe(
					Effect.flatMap(() =>
						this.client.castVote(target, reviewerId, plan.vote),
					),
					Effect.map((): readonly Verdict[] => verdicts),
				);
			}),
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
