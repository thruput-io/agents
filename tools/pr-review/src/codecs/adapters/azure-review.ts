import { Effect } from "effect";
import { Anchor } from "../../domain/anchor.ts";
import { HostError, type UnknownFormat } from "../../domain/errors.ts";
import {
	type FileFinding,
	type LineFinding,
	ReviewVerdicts,
} from "../../domain/review-verdicts.ts";
import { VerdictState } from "../../domain/verdict.ts";
import {
	type Attachment,
	CommentCommentType,
	CommentThreadStatus,
	type GitPullRequest,
	type GitPullRequestCommentThread,
	type IdentityRefWithVote,
} from "../../generated/adapters/azure/client.g.ts";
import type { Verdict } from "../../generated/domain/domain.g.ts";

const RULES_URL = "https://thruput.se/agents/";
const VOTE_APPROVE = 10;
const VOTE_REJECT = -10;
const LINE_OFFSET = 1;

const hostError = (err: Error | HostError | UnknownFormat): HostError =>
	HostError.adopt(err);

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
	return thread;
};

const formatRuleFinding = ([ruleId, v]: readonly [
	LineFinding[0],
	LineFinding[1],
]): string =>
	ruleId.format(
		(label, slug) => `**[${label}](${RULES_URL}#${slug})**\n\n${v.description}`,
	);

const toInlineThread = ([
	ruleId,
	v,
	anchor,
]: LineFinding): GitPullRequestCommentThread => {
	const pos = { line: anchor.line, offset: LINE_OFFSET };
	return encodeThread(formatRuleFinding([ruleId, v]), {
		filePath: toAdoPath(anchor.file),
		rightFileStart: pos,
		rightFileEnd: pos,
	});
};

const fileFinding = ([ruleId, v, anchor]: FileFinding): string =>
	`- \`${anchor.file}\`: ${formatRuleFinding([ruleId, v])}`;

const summaryBody = (
	headSha: string,
	reviewed: ReviewVerdicts,
	[displayName, url]: readonly [string, string],
): string => {
	const link = `Ledger: [${displayName}](${url})`;
	const total = reviewed.all().length;
	const violations =
		reviewed.lineViolations().length + reviewed.fileViolations().length;
	return reviewed.outcome({
		approve: () =>
			`**Verdict: approve**\n\n${total} rules checked at ${headSha} against [the rules](${RULES_URL}): 0 violations.\n\n${link}`,
		requestChanges: () => {
			const header = `**Verdict: request-changes**\n\n${total} rules checked at ${headSha} against [the rules](${RULES_URL}): ${violations} violations.`;
			const files = reviewed.fileViolations().map(fileFinding);
			if (files.length === 0) {
				return `${header}\n\n${link}`;
			}
			return `${header}\n\n${files.join("\n")}\n\n${link}`;
		},
	});
};

const voteFor = (reviewed: ReviewVerdicts): IdentityRefWithVote => ({
	vote: reviewed.outcome({
		approve: () => VOTE_APPROVE,
		requestChanges: () => VOTE_REJECT,
	}),
});

const summaryFinalizer =
	(headSha: string, reviewed: ReviewVerdicts) =>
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
				summaryBody(headSha, reviewed, [displayName, url]),
				undefined,
			),
		] as const);
	};

const toState = (verdict: Verdict): VerdictState => {
	if (verdict.type === "violation") {
		if ("line" in verdict.anchor && typeof verdict.anchor.line === "number") {
			return VerdictState.violation(verdict, Anchor.line(verdict.anchor));
		}
		return VerdictState.violation(verdict, Anchor.file(verdict.anchor));
	}
	if (verdict.type === "clean") {
		return VerdictState.clean(verdict);
	}
	return VerdictState.notApplicable(verdict);
};

const encode = (
	rawPull: GitPullRequest,
	verdicts: readonly Verdict[],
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
	const reviewed = ReviewVerdicts.of(verdicts.map(toState));
	return Effect.succeed([
		headSha,
		reviewed.lineViolations().map(toInlineThread),
		summaryFinalizer(headSha, reviewed),
		voteFor(reviewed),
	] as const);
};

const decode = (
	posted: Effect.Effect<
		readonly GitPullRequestCommentThread[],
		Error | HostError | UnknownFormat
	>,
	verdicts: readonly Verdict[],
): Effect.Effect<readonly Verdict[], HostError> =>
	posted.pipe(
		Effect.mapError(hostError),
		Effect.map((): readonly Verdict[] => verdicts),
	);

export { decode, encode };
