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
	type PullRequest,
	type PullRequestReview,
	type PullsCreateReviewBody,
	type PullsCreateReviewBodyCommentsItem,
	PullsCreateReviewBodyEvent,
} from "../../generated/adapters/github/client.g.ts";
import type { Verdict } from "../../generated/domain/domain.g.ts";

const RULES_URL = "https://thruput.se/agents/";
const COMMIT_ID_KEY = "commit_id";

const hostError = (err: Error | HostError | UnknownFormat): HostError =>
	HostError.adopt(err);

const findingText = ([ruleId, v]: readonly [
	LineFinding[0],
	LineFinding[1],
]): string =>
	ruleId.format(
		(label, slug) => `**[${label}](${RULES_URL}#${slug})**\n\n${v.description}`,
	);

const toComment = ([
	ruleId,
	v,
	anchor,
]: LineFinding): PullsCreateReviewBodyCommentsItem => ({
	path: anchor.file,
	line: anchor.line,
	side: "RIGHT",
	body: findingText([ruleId, v]),
});

const fileLine = ([ruleId, v, anchor]: FileFinding): string =>
	`- \`${anchor.file}\`: ${findingText([ruleId, v])}`;

const summaryFor = (
	sha: PullRequest["head"]["sha"],
	reviewed: ReviewVerdicts,
): string => {
	const total = reviewed.all().length;
	const violations =
		reviewed.lineViolations().length + reviewed.fileViolations().length;
	return reviewed.outcome({
		approve: () =>
			`**Verdict: approve**\n\n${total} rules checked at ${sha} against [the rules](${RULES_URL}): 0 violations.`,
		requestChanges: () => {
			const header = `**Verdict: request-changes**\n\n${total} rules checked at ${sha} against [the rules](${RULES_URL}): ${violations} violations.`;
			const fileLines = reviewed.fileViolations().map(fileLine);
			if (fileLines.length === 0) {
				return header;
			}
			return `${header}\n\n${fileLines.join("\n")}`;
		},
	});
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

const buildBody = (
	sha: PullRequest["head"]["sha"],
	verdicts: readonly Verdict[],
): PullsCreateReviewBody => {
	const reviewed = ReviewVerdicts.of(verdicts.map(toState));
	return {
		[COMMIT_ID_KEY]: sha,
		event: reviewed.outcome({
			approve: () => PullsCreateReviewBodyEvent.APPROVE,
			requestChanges: () => PullsCreateReviewBodyEvent.REQUEST_CHANGES,
		}),
		body: summaryFor(sha, reviewed),
		comments: reviewed.lineViolations().map(toComment),
	};
};

const encode = (
	rawPull: PullRequest,
	verdicts: readonly Verdict[],
): Effect.Effect<PullsCreateReviewBody, HostError> =>
	Effect.succeed(buildBody(rawPull.head.sha, verdicts));

const decode = (
	posted: Effect.Effect<PullRequestReview, Error | HostError | UnknownFormat>,
	verdicts: readonly Verdict[],
): Effect.Effect<readonly Verdict[], HostError> =>
	posted.pipe(
		Effect.mapError(hostError),
		Effect.map((): readonly Verdict[] => verdicts),
	);

export { decode, encode };
