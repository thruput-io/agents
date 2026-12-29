import { Effect } from "effect";
import {
	type LineTarget,
	ReviewTemplates,
} from "../../adapters/shared/review-templates.ts";
import { HostError, type UnknownFormat } from "../../domain/errors.ts";
import type { Review } from "../../domain/review.ts";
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

const reviewerIdFrom = (att: Attachment): Effect.Effect<string, HostError> => {
	const reviewerId = att.author?.id;
	if (!reviewerId) {
		return Effect.fail(
			HostError.fromCause(new Error("attachment response missing author")),
		);
	}
	return Effect.succeed(reviewerId);
};

const voteFor = (violations: number): IdentityRefWithVote => {
	if (violations === 0) {
		return { vote: VOTE_APPROVE };
	}
	return { vote: VOTE_REJECT };
};

const scanThreadsAndRows = (
	review: Review,
): readonly [
	readonly GitPullRequestCommentThread[],
	readonly object[],
	number,
] => {
	const threads: GitPullRequestCommentThread[] = [];
	const rows: object[] = [];
	const counts = ReviewTemplates.scan(review, [
		(target: LineTarget, id: string, desc: string): void => {
			const pos = { line: target.line, offset: LINE_OFFSET };
			threads.push(
				encodeThread(ReviewTemplates.finding(id, desc), {
					filePath: ReviewTemplates.adoPath(target.file),
					rightFileStart: pos,
					rightFileEnd: pos,
				}),
			);
		},
		(file: string, id: string, desc: string): void => {
			threads.push(
				encodeThread(ReviewTemplates.finding(id, desc), {
					filePath: ReviewTemplates.adoPath(file),
				}),
			);
		},
		(row: object): void => {
			rows.push(row);
		},
	]);
	return [threads, rows, counts[1]] as const;
};

const encode = (
	rawPull: GitPullRequest,
	review: Review,
): Effect.Effect<
	readonly [
		readonly GitPullRequestCommentThread[],
		readonly [string, string],
		(attachment: Attachment) => Effect.Effect<string, HostError>,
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
	const [threads, rows, violations] = scanThreadsAndRows(review);
	return Effect.succeed([
		threads,
		ReviewTemplates.azureLedger(headSha, rows),
		reviewerIdFrom,
		voteFor(violations),
	] as const);
};

const decode = <A>(
	effect: Effect.Effect<A, Error | HostError | UnknownFormat>,
): Effect.Effect<A, HostError> =>
	effect.pipe(Effect.mapError((err) => HostError.adopt(err)));

export { decode, encode };
