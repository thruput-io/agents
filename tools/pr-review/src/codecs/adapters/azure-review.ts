import { Effect } from "effect";
import {
	type LineTarget,
	ReviewTemplates,
} from "../../adapters/shared/review-templates.ts";
import { HostError, type UnknownFormat } from "../../domain/errors.ts";
import type { Review } from "../../domain/review.ts";
import {
	type ApiVersionParameter as AdoText,
	type Attachment,
	CommentCommentType,
	type CommentThreadContext,
	CommentThreadStatus,
	type GitPullRequest,
	type GitPullRequestCommentThread,
	type IdentityRefWithVote,
	type PullRequestAttachmentsCreatePathParameters,
	type PullRequestReviewersCreatePullRequestReviewerPathParameters,
	type PullRequestsGetPullRequestPathParameters,
} from "../../generated/adapters/azure/client.g.ts";

class AzureReviewSubmission {
	private readonly threads: readonly GitPullRequestCommentThread[];
	private readonly ledgerFileName: AdoText;
	private readonly ledgerContent: AdoText;
	private readonly reviewerVote: IdentityRefWithVote;
	private readonly resolveReviewer: (
		pull: PullRequestsGetPullRequestPathParameters,
		attachment: Attachment,
	) => Effect.Effect<
		PullRequestReviewersCreatePullRequestReviewerPathParameters,
		HostError
	>;

	private constructor(
		threads: readonly GitPullRequestCommentThread[],
		ledgerFileName: AdoText,
		ledgerContent: AdoText,
	) {
		this.threads = Object.freeze([...threads]);
		this.ledgerFileName = ledgerFileName;
		this.ledgerContent = ledgerContent;
		this.reviewerVote = AzureReviewSubmission.voteFor(threads);
		this.resolveReviewer = AzureReviewSubmission.buildReviewerPath;
		Object.freeze(this);
	}

	private static voteFor(
		threads: readonly GitPullRequestCommentThread[],
	): IdentityRefWithVote {
		const voteApprove = 10;
		const voteReject = -10;
		if (threads.length === 0) {
			return Object.freeze({ vote: voteApprove });
		}
		return Object.freeze({ vote: voteReject });
	}

	private static buildThread(
		content: AdoText,
		threadContext: CommentThreadContext,
	): GitPullRequestCommentThread {
		const comments = [
			Object.freeze({
				parentCommentId: 0,
				commentType: CommentCommentType.text,
				content,
			}),
		];
		Object.freeze(comments);
		return Object.freeze({
			comments,
			status: CommentThreadStatus.active,
			threadContext: Object.freeze(threadContext),
		});
	}

	private static lineThread(
		target: LineTarget,
		id: AdoText,
		desc: AdoText,
	): GitPullRequestCommentThread {
		const lineOffset = 1;
		const pos = Object.freeze({ line: target.line, offset: lineOffset });
		return AzureReviewSubmission.buildThread(
			ReviewTemplates.finding(id, desc),
			{
				filePath: ReviewTemplates.adoPath(target.file),
				rightFileStart: pos,
				rightFileEnd: pos,
			},
		);
	}

	private static buildReviewerPath(
		pull: PullRequestsGetPullRequestPathParameters,
		attachment: Attachment,
	): Effect.Effect<
		PullRequestReviewersCreatePullRequestReviewerPathParameters,
		HostError
	> {
		const reviewerId = attachment.author?.id;
		if (!reviewerId) {
			return Effect.fail(
				HostError.fromCause(new Error("attachment response missing author")),
			);
		}
		return Effect.succeed(Object.freeze({ ...pull, reviewerId }));
	}

	private static collect(
		headSha: AdoText,
		review: Review,
	): AzureReviewSubmission {
		const threads: GitPullRequestCommentThread[] = [];
		const rows: object[] = [];
		ReviewTemplates.scan(review, [
			(target: LineTarget, id: AdoText, desc: AdoText): void => {
				threads.push(AzureReviewSubmission.lineThread(target, id, desc));
			},
			(file: AdoText, id: AdoText, desc: AdoText): void => {
				threads.push(
					AzureReviewSubmission.buildThread(ReviewTemplates.finding(id, desc), {
						filePath: ReviewTemplates.adoPath(file),
					}),
				);
			},
			(row: object): void => {
				rows.push(row);
			},
		]);
		const [fileName, content] = ReviewTemplates.azureLedger(headSha, rows);
		return new AzureReviewSubmission(threads, fileName, content);
	}

	static adoptFailure(
		outcome: Effect.Effect<Review, Error | HostError | UnknownFormat>,
	): Effect.Effect<Review, HostError> {
		return outcome.pipe(Effect.mapError((cause) => HostError.adopt(cause)));
	}

	static from(
		rawPull: GitPullRequest,
		review: Review,
	): Effect.Effect<AzureReviewSubmission, HostError> {
		const headSha = rawPull.lastMergeSourceCommit?.commitId;
		if (!headSha) {
			return Effect.fail(
				HostError.fromCause(new Error("pull request missing head SHA")),
			);
		}
		return Effect.succeed(AzureReviewSubmission.collect(headSha, review));
	}

	attachmentTarget(
		pull: PullRequestsGetPullRequestPathParameters,
	): PullRequestAttachmentsCreatePathParameters {
		return Object.freeze({ ...pull, fileName: this.ledgerFileName });
	}

	attachmentBody(): Blob {
		return new Blob([this.ledgerContent]);
	}

	reviewerTarget(
		pull: PullRequestsGetPullRequestPathParameters,
		attachment: Attachment,
	): Effect.Effect<
		PullRequestReviewersCreatePullRequestReviewerPathParameters,
		HostError
	> {
		return this.resolveReviewer(pull, attachment);
	}

	vote(): IdentityRefWithVote {
		return this.reviewerVote;
	}

	[Symbol.iterator](): Iterator<GitPullRequestCommentThread> {
		return this.threads[Symbol.iterator]();
	}
}

Object.freeze(AzureReviewSubmission);

const encode = (
	rawPull: GitPullRequest,
	review: Review,
): Effect.Effect<AzureReviewSubmission, HostError> =>
	AzureReviewSubmission.from(rawPull, review);

const decode = (
	effect: Effect.Effect<Review, Error | HostError | UnknownFormat>,
): Effect.Effect<Review, HostError> =>
	AzureReviewSubmission.adoptFailure(effect);

export type { AzureReviewSubmission };
export { decode, encode };
