import { Effect } from "effect";
import { HostError, type UnknownFormat } from "../../domain/errors.ts";
import { ReviewVerdicts } from "../../domain/review-verdicts.ts";
import type {
	PullRequest,
	PullRequestReview,
	PullsCreateReviewBody,
	PullsCreateReviewBodyCommentsItem,
} from "../../generated/adapters/github/client.g.ts";
import {
	PullsCreateReviewBody as PullsCreateReviewBodySchema,
	PullsCreateReviewResponse,
	PullsGetResponse,
} from "../../generated/adapters/github/github.g.ts";
import type {
	FileAnchor,
	LineAnchor,
	Verdict,
	Violation,
} from "../../generated/domain/domain.g.ts";

const RULES_URL = "https://thruput.se/agents/";
const COMMIT_ID_KEY = "commit_id";

const hostError = (err: Error | HostError | UnknownFormat): HostError => {
	if (err instanceof Error) {
		return HostError.fromCause(err);
	}
	return err.onCause({
		present: (cause: Error) => HostError.fromCause(cause),
		absent: () => HostError,
	});
};

const findingText = (v: Violation): string =>
	`**${v.ruleId}** ([rules](${RULES_URL}))\n\n${v.description}`;

const toComment = ([v, anchor]: readonly [
	Violation,
	LineAnchor,
]): PullsCreateReviewBodyCommentsItem => ({
	path: anchor.file,
	line: anchor.line,
	side: "RIGHT",
	body: findingText(v),
});

const fileLine = ([v, anchor]: readonly [Violation, FileAnchor]): string =>
	`- \`${anchor.file}\`: ${findingText(v)}`;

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

const buildBody = (
	sha: PullRequest["head"]["sha"],
	verdicts: readonly Verdict[],
): PullsCreateReviewBody => {
	const reviewed = ReviewVerdicts.of(verdicts);
	return PullsCreateReviewBodySchema.encode({
		[COMMIT_ID_KEY]: sha,
		event: reviewed.outcome({
			approve: () => "APPROVE",
			requestChanges: () => "REQUEST_CHANGES",
		}),
		body: summaryFor(sha, reviewed),
		comments: reviewed.lineViolations().map(toComment),
	});
};

const encode = (
	rawPull: PullRequest,
	verdicts: readonly Verdict[],
): Effect.Effect<PullsCreateReviewBody, HostError> =>
	Effect.try(() =>
		buildBody(PullsGetResponse.decode(rawPull).head.sha, verdicts),
	).pipe(Effect.mapError(hostError));

const decode = (
	posted: Effect.Effect<PullRequestReview, Error | HostError | UnknownFormat>,
	verdicts: readonly Verdict[],
): Effect.Effect<readonly Verdict[], HostError> =>
	posted.pipe(
		Effect.mapError(hostError),
		Effect.flatMap((rawCreated) =>
			Effect.try(() => PullsCreateReviewResponse.decode(rawCreated)).pipe(
				Effect.mapError(hostError),
			),
		),
		Effect.map((): readonly Verdict[] => verdicts),
	);

export { decode, encode };
