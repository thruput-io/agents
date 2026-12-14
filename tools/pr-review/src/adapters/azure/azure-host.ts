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
				Effect.tryPromise({
					try: () => this.submitReview(target, verdicts),
					catch: hostFailure,
				}),
			),
		);
	}

	private async submitReview(
		target: AzureTarget,
		verdicts: readonly Verdict[],
	): Promise<readonly Verdict[]> {
		const [pr, reviewerId] = await Promise.all([
			this.client.getPull(target),
			this.client.getReviewerId(target),
		]);
		const plan = encodeReviewPlan(pr.headSha, verdicts);
		await Promise.all([
			...plan.inlineThreads.map((t) => this.client.createThread(target, t)),
			this.client.createThread(target, plan.summaryThread),
		]);
		await this.client.castVote(target, reviewerId, plan.vote);

		return verdicts;
	}

	private resolvePull(
		url: TargetUrl,
		target: AzureTarget,
	): Effect.Effect<PackagedChange, NotReviewable> {
		return Effect.tryPromise({
			try: () =>
				Promise.all([
					this.client.getPull(target),
					this.client.listThreads(target),
				]),
			catch: hostFailure,
		}).pipe(
			Effect.flatMap(([pr, threads]) => checkReviewable(pr, threads)),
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

export { AzureHost };
