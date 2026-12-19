import { Effect } from "effect";
import {
	decode as decodeChange,
	encode as encodeAddress,
} from "../../codecs/adapters/azure-address.ts";
import { encode as encodeReview } from "../../codecs/adapters/azure-review.ts";
import { HostError } from "../../domain/errors.ts";
import type {
	Host,
	NotReviewable,
	PackagedChange,
	Review,
	Session,
	TargetUrl,
	UnknownFormat,
} from "../../domain/index.ts";
import { PackagedChange as PackagedChangeFactory } from "../../domain/packaged-change.ts";
import {
	ItemsListRecursionLevel,
	ItemsListVersionDescriptorVersionType,
	itemsList,
	pullRequestAttachmentsCreate,
	pullRequestReviewersCreatePullRequestReviewer,
	pullRequestsGetPullRequest,
	pullRequestThreadsCreate,
} from "../../generated/adapters/azure/client.g.ts";
import { ReviewTemplates } from "../shared/review-templates.ts";

const API_VERSION = { "api-version": "7.1" } as const;

class AzureHost implements Host {
	private readonly init: RequestInit;

	private constructor(init: RequestInit) {
		this.init = init;
		Object.freeze(this);
	}

	static create(init: RequestInit): AzureHost {
		return new AzureHost(init);
	}

	canHandle(url: TargetUrl): Effect.Effect<TargetUrl, UnknownFormat> {
		return encodeAddress(url).pipe(Effect.as(url));
	}

	getChange(url: TargetUrl): Effect.Effect<PackagedChange, NotReviewable> {
		return encodeAddress(url).pipe(
			Effect.flatMap(([org, proj, repo, prId]) => {
				const refs = Effect.tryPromise(() =>
					pullRequestsGetPullRequest(
						org,
						proj,
						repo,
						prId,
						API_VERSION,
						this.init,
					),
				).pipe(
					Effect.map((res) => res.data),
					Effect.mapError((err: Error): HostError => HostError.adopt(err)),
					Effect.flatMap(decodeChange),
				);
				return PackagedChangeFactory.fromRefs(url, refs, ([baseSha, headSha]) =>
					Effect.all(
						[baseSha, headSha].map((sha) =>
							Effect.tryPromise(async () => {
								const res = await itemsList(
									org,
									proj,
									repo,
									{
										...API_VERSION,
										scopePath: "/",
										recursionLevel: ItemsListRecursionLevel.full,
										$format: "zip",
										"versionDescriptor.version": sha,
										"versionDescriptor.versionType":
											ItemsListVersionDescriptorVersionType.commit,
									},
									this.init,
								);
								return new Uint8Array(await (res.data as Blob).arrayBuffer());
							}),
						),
						{ concurrency: Number.POSITIVE_INFINITY },
					).pipe(Effect.map(([base, head]) => [base, head] as const)),
				);
			}),
		);
	}

	postReport(
		session: Session,
		review: Review,
	): Effect.Effect<Review, HostError> {
		return encodeAddress(session.targetUrl()).pipe(
			Effect.flatMap(([org, proj, repo, prId]) =>
				Effect.tryPromise(() =>
					pullRequestsGetPullRequest(
						org,
						proj,
						repo,
						prId,
						API_VERSION,
						this.init,
					),
				).pipe(
					Effect.flatMap((res) => encodeReview(res.data, review)),
					Effect.flatMap(([headSha, inlineThreads, finalize, vote]) => {
						const [fileName, content] = ReviewTemplates.azureLedger(
							headSha,
							review,
						);
						return Effect.tryPromise(() =>
							pullRequestAttachmentsCreate(
								org,
								proj,
								repo,
								prId,
								fileName,
								new Blob([content]),
								API_VERSION,
								this.init,
							),
						).pipe(
							Effect.flatMap((res) => finalize(res.data)),
							Effect.flatMap(([reviewerId, summaryThread]) =>
								Effect.all(
									[...inlineThreads, summaryThread].map((body) =>
										Effect.tryPromise(() =>
											pullRequestThreadsCreate(
												org,
												proj,
												repo,
												prId,
												body,
												API_VERSION,
												this.init,
											),
										),
									),
									{ concurrency: Number.POSITIVE_INFINITY },
								).pipe(
									Effect.flatMap(() =>
										Effect.tryPromise(() =>
											pullRequestReviewersCreatePullRequestReviewer(
												org,
												proj,
												repo,
												prId,
												reviewerId,
												vote,
												API_VERSION,
												this.init,
											),
										),
									),
								),
							),
						);
					}),
				),
			),
			Effect.mapError(
				(err: Error | HostError | UnknownFormat): HostError =>
					HostError.adopt(err),
			),
			Effect.as(review),
		);
	}
}

export { AzureHost };
