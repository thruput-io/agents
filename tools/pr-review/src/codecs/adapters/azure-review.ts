import { Effect } from "effect";
import { CommitSha } from "../../domain/commit-sha.ts";
import { HostError, type UnknownFormat } from "../../domain/errors.ts";
import type { InlineFinding } from "../../domain/inline-finding.ts";
import type { LedgerDocument } from "../../domain/ledger-document.ts";
import { ReviewReport } from "../../domain/review-report.ts";
import {
	PullRequestAttachmentsCreateResponse,
	PullRequestReviewersCreatePullRequestReviewerBody,
	PullRequestsGetPullRequestResponse,
	PullRequestThreadsCreateBody,
	PullRequestThreadsCreateResponse,
} from "../../generated/adapters/azure/azure.g.ts";
import {
	type Attachment,
	type Comment,
	CommentCommentType,
	CommentThreadStatus,
	type GitPullRequest,
	type GitPullRequestCommentThread,
	type IdentityRefWithVote,
} from "../../generated/adapters/azure/client.g.ts";
import type { Verdict } from "../../generated/domain/domain.g.ts";

const VOTE_APPROVE = 10;
const VOTE_REJECT = -10;
const LINE_OFFSET = 1;

const hostError = (err: Error | HostError | UnknownFormat): HostError => {
	if (err instanceof Error) {
		return HostError.fromCause(err);
	}
	return HostError.withDetails(err.details());
};

const toAdoPath = (path: string): string => {
	if (path.startsWith("/")) {
		return path;
	}
	return `/${path}`;
};

const encodeThread = (
	thread: GitPullRequestCommentThread,
): GitPullRequestCommentThread => {
	PullRequestThreadsCreateBody.encode(thread);
	return thread;
};

const commentFor = (content: string): Comment[] => [
	{ parentCommentId: 0, commentType: CommentCommentType.text, content },
];

const encodeSummaryThread = (content: string): GitPullRequestCommentThread =>
	encodeThread({
		comments: commentFor(content),
		status: CommentThreadStatus.active,
	});

const toInlineThread = (finding: InlineFinding): GitPullRequestCommentThread =>
	finding.fold((file, line, body) => {
		const pos = { line, offset: LINE_OFFSET };
		return encodeThread({
			comments: commentFor(body),
			status: CommentThreadStatus.active,
			threadContext: {
				filePath: toAdoPath(file),
				rightFileStart: pos,
				rightFileEnd: pos,
			},
		});
	});

const voteFor = (report: ReviewReport): IdentityRefWithVote => {
	const vote = report.outcome({
		approve: () => VOTE_APPROVE,
		requestChanges: () => VOTE_REJECT,
	});
	PullRequestReviewersCreatePullRequestReviewerBody.encode({ vote });
	return { vote };
};

const encodeSummary = (
	report: ReviewReport,
	raw: Attachment,
): Effect.Effect<readonly [string, GitPullRequestCommentThread], HostError> =>
	Effect.try(() => {
		const att = PullRequestAttachmentsCreateResponse.decode(raw);
		const reviewerId = att.author?.id;
		const { displayName, url } = att;
		if (!(reviewerId && displayName && url)) {
			return Effect.fail(
				HostError.withDetails("attachment response missing author or url"),
			);
		}
		return report.foldSummary((summary) =>
			Effect.succeed([
				reviewerId,
				encodeSummaryThread(`${summary}\n\nLedger: [${displayName}](${url})`),
			] as const),
		);
	}).pipe(Effect.mapError(hostError), Effect.flatten);

const encode = (
	rawPull: GitPullRequest,
	verdicts: readonly Verdict[],
): Effect.Effect<
	readonly [
		LedgerDocument,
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
> =>
	Effect.try(() => {
		const headSha =
			PullRequestsGetPullRequestResponse.decode(rawPull).lastMergeSourceCommit
				?.commitId;
		if (!headSha) {
			return Effect.fail(
				HostError.withDetails("pull request missing head SHA"),
			);
		}
		const report = ReviewReport.of(CommitSha.of(headSha), verdicts);
		const inlineThreads = report.mapFindings(toInlineThread);
		const finalize = (
			att: Attachment,
		): Effect.Effect<
			readonly [string, GitPullRequestCommentThread],
			HostError
		> => encodeSummary(report, att);
		return Effect.succeed([
			report.ledger(),
			inlineThreads,
			finalize,
			voteFor(report),
		] as const);
	}).pipe(Effect.mapError(hostError), Effect.flatten);

const decodeThread = (
	thread: GitPullRequestCommentThread,
): GitPullRequestCommentThread =>
	PullRequestThreadsCreateResponse.decode(thread);

const decode = (
	posted: Effect.Effect<
		readonly GitPullRequestCommentThread[],
		Error | HostError | UnknownFormat
	>,
	verdicts: readonly Verdict[],
): Effect.Effect<readonly Verdict[], HostError> =>
	posted.pipe(
		Effect.mapError(hostError),
		Effect.flatMap((threads) =>
			Effect.try(() => threads.map(decodeThread)).pipe(
				Effect.mapError(hostError),
			),
		),
		Effect.map((): readonly Verdict[] => verdicts),
	);

export { decode, encode };
