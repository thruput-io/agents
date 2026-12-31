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

class AzureHost implements Host {
	private readonly init: RequestInit;
	private readonly encodeAzureUrl: typeof encodeAddress;

	private constructor(init: RequestInit) {
		this.init = init;
		this.encodeAzureUrl = encodeAddress;
		Object.freeze(this);
	}

	applyThreadOperation(
		op: ThreadOperation,
		s: Session,
	): Effect.Effect<ThreadOperation, HostError | UnknownFormat> {
		return Effect.andThen(this.encodeAzureUrl(s.targetUrl()), op.unsupported());
	}

	static create(init: RequestInit): AzureHost {
		return new AzureHost(init);
	}

	canHandle(url: TargetUrl): Effect.Effect<TargetUrl, UnknownFormat> {
		return this.encodeAzureUrl(url).pipe(Effect.as(url));
	}

	getChange(url: TargetUrl): Effect.Effect<PackagedChange, NotReviewable> {
		return this.encodeAzureUrl(url).pipe(
			Effect.flatMap((coords) => {
				const [org, proj, repo] = coords;
				return decodePull(
					url,
					getAzurePull(coords, this.init),
					(mergeCommits) =>
						Effect.all(
							[
								downloadAzureZip([org, proj, repo], mergeCommits[0], this.init),
								downloadAzureZip([org, proj, repo], mergeCommits[1], this.init),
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
			Effect.flatMap((encoded) => this.sendLedgerAndThreads(coords, encoded)),
			Effect.as(review),
		);
	}

	private sendLedgerAndThreads(
		coords: AzureCoords,
		encoded: Effect.Success<ReturnType<typeof encodeReview>>,
	): Effect.Effect<void, Error | HostError> {
		return uploadAzureAttachment(coords, encoded[1], this.init).pipe(
			Effect.flatMap((att) => encoded[2](att)),
			Effect.flatMap((reviewerId) =>
				publishAzureThreadsAndVote(
					coords,
					[encoded[0], reviewerId, encoded[3]],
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
			this.encodeAzureUrl(target).pipe(
				Effect.flatMap((coords) => this.publishReview(coords, review)),
			),
		);
	}
}

export { AzureHost };
