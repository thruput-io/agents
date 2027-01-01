import { Effect } from "effect";
import type { AzureTargetUrl } from "../../codecs/adapters/azure-address.ts";
import type { AzureReviewSubmission } from "../../codecs/adapters/azure-review.ts";
import type { HostError } from "../../domain/index.ts";
import {
	type ApiVersionParameter,
	type Attachment,
	type GitPullRequest,
	getItemsListUrl,
	type IdentityRefWithVote,
	ItemsListRecursionLevel,
	ItemsListVersionDescriptorVersionType,
	type PullRequestAttachmentsCreateParams,
	type PullRequestReviewersCreatePullRequestReviewerPathParameters,
	pullRequestAttachmentsCreate,
	pullRequestReviewersCreatePullRequestReviewer,
	pullRequestsGetPullRequest,
	pullRequestThreadsCreate,
} from "../../generated/adapters/azure/client.g.ts";

class AzureClient {
	private readonly init: RequestInit;

	private constructor(init: RequestInit) {
		this.init = init;
		Object.freeze(this);
	}

	static create(init: RequestInit): AzureClient {
		return new AzureClient(init);
	}

	private static apiVersion(): PullRequestAttachmentsCreateParams {
		return { "api-version": "7.1" };
	}

	private static readOkBlob(res: Response): Effect.Effect<Blob, Error> {
		if (!res.ok) {
			return Effect.fail(new Error(res.statusText));
		}
		return Effect.tryPromise(() => res.blob());
	}

	private downloadVersionZip(
		target: AzureTargetUrl,
		commitId: Effect.Effect<ApiVersionParameter, Error>,
	): Effect.Effect<Uint8Array, Error> {
		return commitId.pipe(
			Effect.flatMap((version) =>
				Effect.tryPromise(() =>
					fetch(
						getItemsListUrl(target.repository(), {
							...AzureClient.apiVersion(),
							scopePath: "/",
							recursionLevel: ItemsListRecursionLevel.full,
							$format: "zip",
							"versionDescriptor.version": version,
							"versionDescriptor.versionType":
								ItemsListVersionDescriptorVersionType.commit,
						}),
						this.init,
					),
				),
			),
			Effect.flatMap((res) => AzureClient.readOkBlob(res)),
			Effect.flatMap((blob) =>
				Effect.tryPromise(async () => new Uint8Array(await blob.arrayBuffer())),
			),
		);
	}

	private uploadAttachment(
		target: AzureTargetUrl,
		submission: AzureReviewSubmission,
	): Effect.Effect<Attachment, Error> {
		const httpCreated = 201;
		const httpAccepted = 202;
		return Effect.tryPromise(() =>
			pullRequestAttachmentsCreate(
				submission.attachmentTarget(target.pullRequest()),
				submission.attachmentBody(),
				AzureClient.apiVersion(),
				this.init,
			),
		).pipe(
			Effect.flatMap((res) => {
				if ([httpCreated, httpAccepted].some((code) => code === res.status)) {
					return Effect.succeed(res.data);
				}
				return Effect.fail(new Error(`Azure DevOps HTTP ${res.status}`));
			}),
		);
	}

	private createThreads(
		target: AzureTargetUrl,
		submission: AzureReviewSubmission,
	): Effect.Effect<void, Error> {
		const path = target.threadsTarget();
		const params = AzureClient.apiVersion();
		return Effect.all(
			Array.from(submission, (body) =>
				Effect.tryPromise(() =>
					pullRequestThreadsCreate(path, body, params, this.init),
				),
			),
			{ concurrency: Number.POSITIVE_INFINITY },
		).pipe(Effect.asVoid);
	}

	private publishThreadsAndVote(
		target: AzureTargetUrl,
		submission: AzureReviewSubmission,
		reviewer: PullRequestReviewersCreatePullRequestReviewerPathParameters,
	): Effect.Effect<IdentityRefWithVote, Error> {
		return this.createThreads(target, submission).pipe(
			Effect.flatMap(() =>
				Effect.tryPromise(() =>
					pullRequestReviewersCreatePullRequestReviewer(
						reviewer,
						submission.vote(),
						AzureClient.apiVersion(),
						this.init,
					),
				),
			),
			Effect.map((res) => res.data),
		);
	}

	getPull(target: AzureTargetUrl): Effect.Effect<GitPullRequest, Error> {
		const httpOk = 200;
		return Effect.tryPromise(() =>
			pullRequestsGetPullRequest(
				target.pullRequest(),
				AzureClient.apiVersion(),
				this.init,
			),
		).pipe(
			Effect.flatMap((res) => {
				if (res.status === httpOk) {
					return Effect.succeed(res.data);
				}
				return Effect.fail(new Error(`Azure DevOps HTTP ${res.status}`));
			}),
		);
	}

	downloadBaseZip(
		target: AzureTargetUrl,
		pull: GitPullRequest,
	): Effect.Effect<Uint8Array, Error> {
		return this.downloadVersionZip(
			target,
			Effect.fromNullishOr(pull.lastMergeTargetCommit?.commitId),
		);
	}

	downloadHeadZip(
		target: AzureTargetUrl,
		pull: GitPullRequest,
	): Effect.Effect<Uint8Array, Error> {
		return this.downloadVersionZip(
			target,
			Effect.fromNullishOr(pull.lastMergeSourceCommit?.commitId),
		);
	}

	submitReview(
		target: AzureTargetUrl,
		submission: AzureReviewSubmission,
	): Effect.Effect<IdentityRefWithVote, Error | HostError> {
		return this.uploadAttachment(target, submission).pipe(
			Effect.flatMap((attachment) =>
				submission.reviewerTarget(target.pullRequest(), attachment),
			),
			Effect.flatMap((reviewer) =>
				this.publishThreadsAndVote(target, submission, reviewer),
			),
		);
	}
}

Object.freeze(AzureClient);

export { AzureClient };
