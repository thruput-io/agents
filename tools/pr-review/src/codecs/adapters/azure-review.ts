import type { Verdict } from "../../domain/index.ts";
import type {
	InlineThreadBody,
	SummaryThreadBody,
	VoteBody,
} from "../../generated/adapters/azure/azure.g.ts";

const RULES_URL = "https://thruput.se/agents/";
const COMMENT_TYPE_TEXT = 1;
const THREAD_STATUS_ACTIVE = 1;
const LINE_OFFSET = 1;
const VOTE_APPROVE = 10;
const VOTE_REJECT = -10;

interface AzureReviewPlan {
	readonly inlineThreads: readonly InlineThreadBody[];
	readonly summaryThread: SummaryThreadBody;
	readonly vote: VoteBody;
}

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

const encodeReviewPlan = (
	headSha: string,
	verdicts: readonly Verdict[],
): AzureReviewPlan => {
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

	return {
		inlineThreads,
		summaryThread: summaryThreadFor(
			summaryText(headSha, verdicts.length, [inlineThreads.length, fileLevel]),
		),
		vote: voteFor(inlineThreads.length + fileLevel.length),
	};
};

export { encodeReviewPlan };
