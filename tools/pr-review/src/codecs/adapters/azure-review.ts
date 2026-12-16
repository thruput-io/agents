import { Effect } from "effect";
import { HostError, type UnknownFormat } from "../../domain/errors.ts";
import { ReviewVerdicts } from "../../domain/review-verdicts.ts";
import {
	PullRequestAttachmentsCreateResponse,
	PullRequestReviewersCreatePullRequestReviewerBody,
	PullRequestsGetPullRequestResponse,
	PullRequestThreadsCreateBody,
	PullRequestThreadsCreateResponse,
} from "../../generated/adapters/azure/azure.g.ts";
import {
	type Attachment,
	CommentCommentType,
	CommentThreadStatus,
	type GitPullRequest,
	type GitPullRequestCommentThread,
	type IdentityRefWithVote,
} from "../../generated/adapters/azure/client.g.ts";
import type {
	LineAnchor,
	Verdict,
	Violation,
} from "../../generated/domain/domain.g.ts";

const RULES_URL = "https://thruput.se/agents/";
const VOTE_APPROVE = 10;
const VOTE_REJECT = -10;
const LINE_OFFSET = 1;

const hostError = (err: Error | HostError | UnknownFormat): HostError => {
	if (err instanceof Error) {
		return HostError.fromCause(err);
	}
	return err.onCause({
		present: (cause: Error) => HostError.fromCause(cause),
		absent: () => HostError,
	});
};

const toAdoPath = (path: string): string => {
	if (path.startsWith("/")) {
		return path;
	}
	return `/${path}`;
};

const encodeThread = (
	content: string,
	threadContext: GitPullRequestCommentThread["threadContext"],
): GitPullRequestCommentThread => {
	const base: GitPullRequestCommentThread = {
		comments: [
			{ parentCommentId: 0, commentType: CommentCommentType.text, content },
		],
		status: CommentThreadStatus.active,
	};
	let thread = base;
	if (threadContext !== undefined) {
		thread = { ...base, threadContext };
	}
	PullRequestThreadsCreateBody.encode(thread);
	return thread;
};

const toInlineThread = ([v, anchor]: readonly [
	Violation,
	LineAnchor,
]): GitPullRequestCommentThread => {
	const pos = { line: anchor.line, offset: LINE_OFFSET };
	const content = `**${v.ruleId}** ([rules](${RULES_URL}))\n\n${v.description}`;
	return encodeThread(content, {
		filePath: toAdoPath(anchor.file),
		rightFileStart: pos,
		rightFileEnd: pos,
	});
};

const voteFor = (reviewed: ReviewVerdicts): IdentityRefWithVote => {
	const vote = reviewed.outcome({
		approve: () => VOTE_APPROVE,
		requestChanges: () => VOTE_REJECT,
	});
	PullRequestReviewersCreatePullRequestReviewerBody.encode({ vote });
	return { vote };
};

const encodeSummary = (
	raw: Attachment,
	buildSummary: (link: readonly [string, string]) => string,
): Effect.Effect<readonly [string, GitPullRequestCommentThread], HostError> =>
	Effect.try(() => {
		const att = PullRequestAttachmentsCreateResponse.decode(raw);
		const reviewerId = att.author?.id;
		const { displayName, url } = att;
		if (!(reviewerId && displayName && url)) {
			return Effect.fail(
				HostError.fromCause(
					new Error("attachment response missing author or url"),
				),
			);
		}
		const content = buildSummary([displayName, url]);
		return Effect.succeed([
			reviewerId,
			encodeThread(content, undefined),
		] as const);
	}).pipe(Effect.mapError(hostError), Effect.flatten);

const encode = (
	rawPull: GitPullRequest,
	verdicts: readonly Verdict[],
): Effect.Effect<
	readonly [
		string,
		readonly GitPullRequestCommentThread[],
		(
			attachment: Attachment,
			buildSummary: (link: readonly [string, string]) => string,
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
				HostError.fromCause(new Error("pull request missing head SHA")),
			);
		}
		const reviewed = ReviewVerdicts.of(verdicts);
		return Effect.succeed([
			headSha,
			reviewed.lineViolations().map(toInlineThread),
			encodeSummary,
			voteFor(reviewed),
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
