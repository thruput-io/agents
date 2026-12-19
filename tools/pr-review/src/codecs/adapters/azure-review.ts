import { Effect } from "effect";
import { ReviewTemplates } from "../../adapters/shared/review-templates.ts";
import { HostError } from "../../domain/errors.ts";
import type { LineViolation, Review } from "../../domain/review.ts";
import {
	type Attachment,
	CommentCommentType,
	CommentThreadStatus,
	type GitPullRequest,
	type GitPullRequestCommentThread,
	type IdentityRefWithVote,
} from "../../generated/adapters/azure/client.g.ts";

const VOTE_APPROVE = 10;
const VOTE_REJECT = -10;
const LINE_OFFSET = 1;

const encodeThread = (
	content: string,
	threadContext: GitPullRequestCommentThread["threadContext"],
): GitPullRequestCommentThread => {
	const comments = [
		{ parentCommentId: 0, commentType: CommentCommentType.text, content },
	];
	const status = CommentThreadStatus.active;
	if (threadContext === undefined) {
		return { comments, status };
	}
	return { comments, status, threadContext };
};

const toInlineThread = ([
	ruleId,
	anchor,
	description,
]: LineViolation): GitPullRequestCommentThread =>
	anchor.format(({ file, line }) => {
		const pos = { line, offset: LINE_OFFSET };
		return encodeThread(ReviewTemplates.finding(ruleId, description), {
			filePath: ReviewTemplates.adoPath(file),
			rightFileStart: pos,
			rightFileEnd: pos,
		});
	});

const voteFor = (review: Review): IdentityRefWithVote => ({
	vote: review.outcome({
		approve: () => VOTE_APPROVE,
		requestChanges: () => VOTE_REJECT,
	}),
});

const summaryFinalizer =
	(headSha: string, review: Review) =>
	(
		att: Attachment,
	): Effect.Effect<
		readonly [string, GitPullRequestCommentThread],
		HostError
	> => {
		const reviewerId = att.author?.id;
		const { displayName, url } = att;
		if (!(reviewerId && displayName && url)) {
			return Effect.fail(
				HostError.fromCause(
					new Error("attachment response missing author or url"),
				),
			);
		}
		return Effect.succeed([
			reviewerId,
			encodeThread(
				ReviewTemplates.azureSummary(headSha, review, [displayName, url]),
				undefined,
			),
		] as const);
	};

const encode = (
	rawPull: GitPullRequest,
	review: Review,
): Effect.Effect<
	readonly [
		string,
		readonly GitPullRequestCommentThread[],
		(
			attachment: Attachment,
		) => Effect.Effect<
			readonly [string, GitPullRequestCommentThread],
			HostError
		>,
		IdentityRefWithVote,
	],
	HostError
> => {
	const headSha = rawPull.lastMergeSourceCommit?.commitId;
	if (!headSha) {
		return Effect.fail(
			HostError.fromCause(new Error("pull request missing head SHA")),
		);
	}
	return Effect.succeed([
		headSha,
		review.lineViolations().map(toInlineThread),
		summaryFinalizer(headSha, review),
		voteFor(review),
	] as const);
};

export { encode };
