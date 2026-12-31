import { Effect } from "effect";
import {
	decode as decodePull,
	encode as encodeAddress,
} from "../../codecs/adapters/azure-address.ts";
import {
	decode as decodeReviewResult,
	encode as encodeReview,
} from "../../codecs/adapters/azure-review.ts";
import type {
	Host,
	HostError,
	NotReviewable,
	PackagedChange,
	Review,
	Session,
	TargetUrl,
	ThreadOperation,
	UnknownFormat,
} from "../../domain/index.ts";
import {
	type AzureCoords,
	downloadAzureZip,
	getAzurePull,
	publishAzureThreadsAndVote,
	uploadAzureAttachment,
} from "./azure-client.ts";

const checkAzureUrl = (
	url: TargetUrl,
): Effect.Effect<TargetUrl, UnknownFormat> =>
	encodeAddress(url).pipe(Effect.as(url));

const rejectAzureThread = (
	operation: ThreadOperation,
): Effect.Effect<ThreadOperation, HostError> => operation.unsupported();

class AzureHost implements Host {
	private readonly init: RequestInit;

	private constructor(init: RequestInit) {
		this.init = init;
		Object.freeze(this);
	}

	static create(init: RequestInit): AzureHost {
		return new AzureHost(init);
	}

	readonly canHandle = checkAzureUrl;
	readonly applyThreadOperation = rejectAzureThread;

	getChange(url: TargetUrl): Effect.Effect<PackagedChange, NotReviewable> {
		return encodeAddress(url).pipe(
			Effect.flatMap((coords) => {
				const [org, proj, repo] = coords;
				return decodePull(
					url,
					getAzurePull(coords, this.init),
					([baseSha, headSha]) =>
						Effect.all(
							[
								downloadAzureZip([org, proj, repo], baseSha, this.init),
								downloadAzureZip([org, proj, repo], headSha, this.init),
							] as const,
							{ concurrency: Number.POSITIVE_INFINITY },
						),
				);
			}),
		);
	}

	private publishReview(
		coords: AzureCoords,
		review: Review,
	): Effect.Effect<Review, Error | HostError> {
		return getAzurePull(coords, this.init).pipe(
			Effect.flatMap((pr) => encodeReview(pr, review)),
			Effect.flatMap(([inlineThreads, ledger, finalize, vote]) =>
				this.sendLedgerAndThreads(coords, ledger, [
					inlineThreads,
					finalize,
					vote,
				]),
			),
			Effect.as(review),
		);
	}

	private sendLedgerAndThreads(
		coords: AzureCoords,
		ledger: readonly [string, string],
		[inlineThreads, finalize, vote]: readonly [
			Parameters<typeof publishAzureThreadsAndVote>[1][0],
			Effect.Success<ReturnType<typeof encodeReview>>[2],
			Parameters<typeof publishAzureThreadsAndVote>[1][2],
		],
	): Effect.Effect<void, Error | HostError> {
		return uploadAzureAttachment(coords, ledger, this.init).pipe(
			Effect.flatMap((att) => finalize(att)),
			Effect.flatMap((reviewerId) =>
				publishAzureThreadsAndVote(
					coords,
					[inlineThreads, reviewerId, vote],
					this.init,
				),
			),
		);
	}

	postReport(
		session: Session,
		review: Review,
	): Effect.Effect<Review, HostError> {
		const target = session.targetUrl();
		return decodeReviewResult(
			encodeAddress(target).pipe(
				Effect.flatMap((coords) => this.publishReview(coords, review)),
			),
		);
	}
}

export { AzureHost };
