import { Effect } from "effect";
import { HostError, type UnknownFormat } from "../../domain/errors.ts";
import type { Verdict } from "../../domain/index.ts";
import {
	ConnectionDataGetResponse,
	PullRequestReviewersVoteBody,
	PullRequestsGetResponse,
	PullRequestThreadsCreateBody,
	PullRequestThreadsCreateResponse,
} from "../../generated/adapters/azure/azure.g.ts";
import type {
	AzurePullRequest,
	ConnectionData,
	CreatedThread,
	CreateThreadBody,
	InlineThreadBody,
	SummaryThreadBody,
	VoteBody,
} from "../../generated/adapters/azure/client.g.ts";

const RULES_URL = "https://thruput.se/agents/";
const COMMENT_TYPE_TEXT = 1;
const THREAD_STATUS_ACTIVE = 1;
const LINE_OFFSET = 1;
const VOTE_APPROVE = 10;
const VOTE_REJECT = -10;

const hostError = (err: Error | HostError | UnknownFormat): HostError => {
	if (err instanceof Error) {
		return HostError.fromCause(err);
	}
	return HostError.withDetails(err.details());
};

const findingText = (ruleId: string, description: string): string =>
	`${description} breaks **${ruleId}** ([rules](${RULES_URL})).`;

const inlineThreadFor = (
	file: string,
	line: number,
	content: string,
): InlineThreadBody => ({
	comments: [{ parentCommentId: 0, commentType: COMMENT_TYPE_TEXT, content }],
	status: THREAD_STATUS_ACTIVE,
	threadContext: {
		filePath: `/${file}`,
		rightFileStart: { line, offset: LINE_OFFSET },
		rightFileEnd: { line, offset: LINE_OFFSET },
	},
});

const summaryThreadFor = (content: string): SummaryThreadBody => ({
	comments: [{ parentCommentId: 0, commentType: COMMENT_TYPE_TEXT, content }],
	status: THREAD_STATUS_ACTIVE,
});

const summaryText = (
	headSha: string,
	totalRules: number,
	[inlineCount, fileLevel]: readonly [number, readonly string[]],
): string => {
	const totalViolations = inlineCount + fileLevel.length;

	if (totalViolations === 0) {
		return `**Verdict: approve**\n\n${totalRules} rules checked at ${headSha} against [the rules](${RULES_URL}): 0 violations.`;
	}

	const header = `**Verdict: request-changes**\n\n${totalRules} rules checked at ${headSha} against [the rules](${RULES_URL}): ${totalViolations} violations.`;

	if (fileLevel.length === 0) {
		return header;
	}

	return `${header}\n\n${fileLevel.join("\n")}`;
};

const voteFor = (violationCount: number): VoteBody => {
	if (violationCount > 0) {
		return { vote: VOTE_REJECT };
	}

	return { vote: VOTE_APPROVE };
};

const classifyVerdicts = (
	verdicts: readonly Verdict[],
): readonly [InlineThreadBody[], string[]] => {
	const inlineThreads: InlineThreadBody[] = [];
	const fileLevel: string[] = [];

	for (const verdict of verdicts) {
		if (verdict.type === "violation") {
			const message = findingText(verdict.ruleId, verdict.description);

			if ("line" in verdict.anchor && typeof verdict.anchor.line === "number") {
				inlineThreads.push(
					inlineThreadFor(verdict.anchor.file, verdict.anchor.line, message),
				);
			} else {
				fileLevel.push(`- \`${verdict.anchor.file}\`: ${message}`);
			}
		}
	}

	return [inlineThreads, fileLevel];
};

const encode = (
	context: readonly [AzurePullRequest, ConnectionData],
	verdicts: readonly Verdict[],
): Effect.Effect<
	readonly [string, readonly CreateThreadBody[], VoteBody],
	HostError
> =>
	Effect.try(() => {
		const [rawPull, rawConnection] = context;
		const headSha =
			PullRequestsGetResponse.decode(rawPull).lastMergeSourceCommit.commitId;
		const reviewerId =
			ConnectionDataGetResponse.decode(rawConnection).authenticatedUser.id;
		const [inlineThreads, fileLevel] = classifyVerdicts(verdicts);
		const summary = summaryThreadFor(
			summaryText(headSha, verdicts.length, [inlineThreads.length, fileLevel]),
		);
		const threads = [...inlineThreads, summary].map((thread) =>
			PullRequestThreadsCreateBody.encode(thread),
		);
		const vote = PullRequestReviewersVoteBody.encode(
			voteFor(inlineThreads.length + fileLevel.length),
		);

		return [reviewerId, threads, vote] as const;
	}).pipe(Effect.mapError(hostError));

const decodeThreads = (
	threads: readonly CreatedThread[],
): readonly CreatedThread[] =>
	threads.map((thread) => PullRequestThreadsCreateResponse.decode(thread));

const decode = (
	posted: Effect.Effect<
		readonly CreatedThread[],
		Error | HostError | UnknownFormat
	>,
	verdicts: readonly Verdict[],
): Effect.Effect<readonly Verdict[], HostError> =>
	posted.pipe(
		Effect.mapError(hostError),
		Effect.flatMap((threads) =>
			Effect.try(() => decodeThreads(threads)).pipe(Effect.mapError(hostError)),
		),
		Effect.map((): readonly Verdict[] => verdicts),
	);

export { decode, encode };
