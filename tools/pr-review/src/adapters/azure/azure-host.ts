import { Effect } from "effect";
import {
	type AzureTargetUrl,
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
import { AzureClient } from "./azure-client.ts";

class AzureHost implements Host {
	private readonly client: AzureClient;
	private readonly resolveAddress: typeof encodeAddress;
	private readonly refuseThread: (
		operation: ThreadOperation,
	) => Effect.Effect<ThreadOperation, HostError>;

	private constructor(client: AzureClient) {
		this.client = client;
		this.resolveAddress = encodeAddress;
		this.refuseThread = (
			operation: ThreadOperation,
		): Effect.Effect<ThreadOperation, HostError> => operation.unsupported();
		Object.freeze(this);
	}

	static create(init: RequestInit): AzureHost {
		return new AzureHost(AzureClient.create(init));
	}

	private fetchPackagedChange(
		target: AzureTargetUrl,
	): Effect.Effect<PackagedChange, NotReviewable> {
		return target
			.reviewablePull(this.client.getPull(target))
			.pipe(
				Effect.flatMap((pull) =>
					decodePull(
						target,
						this.client.downloadBaseZip(target, pull),
						this.client.downloadHeadZip(target, pull),
					),
				),
			);
	}

	private publishReview(
		target: AzureTargetUrl,
		review: Review,
	): Effect.Effect<Review, Error | HostError> {
		return this.client.getPull(target).pipe(
			Effect.flatMap((pull) => encodeReview(pull, review)),
			Effect.flatMap((submission) =>
				this.client.submitReview(target, submission),
			),
			Effect.as(review),
		);
	}

	canHandle(url: TargetUrl): Effect.Effect<TargetUrl, UnknownFormat> {
		return this.resolveAddress(url).pipe(Effect.as(url));
	}

	applyThreadOperation(
		operation: ThreadOperation,
	): Effect.Effect<ThreadOperation, HostError> {
		return this.refuseThread(operation);
	}

	getChange(url: TargetUrl): Effect.Effect<PackagedChange, NotReviewable> {
		return this.resolveAddress(url).pipe(
			Effect.flatMap((target) => this.fetchPackagedChange(target)),
		);
	}

	postReport(
		session: Session,
		review: Review,
	): Effect.Effect<Review, HostError> {
		return decodeReviewResult(
			this.resolveAddress(session.targetUrl()).pipe(
				Effect.flatMap((target) => this.publishReview(target, review)),
			),
		);
	}
}

Object.freeze(AzureHost);

export { AzureHost };
