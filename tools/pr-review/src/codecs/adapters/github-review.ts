import { Effect } from "effect";
import { HostError, type UnknownFormat } from "../../domain/errors.ts";
import type { Verdict } from "../../domain/index.ts";
import type {
	CreatedReview,
	CreateReviewBody,
	PullRequest,
	ReviewComment,
} from "../../generated/adapters/github/client.g.ts";
import {
	PullsCreateReviewBody,
	PullsCreateReviewResponse,
	PullsGetResponse,
} from "../../generated/adapters/github/github.g.ts";

const RULES_URL = "https://thruput.se/agents/";
const COMMIT_ID_KEY = "commit_id";

const hostError = (err: Error | HostError | UnknownFormat): HostError => {
	if (err instanceof Error) {
		return HostError.fromCause(err);
	}
	return HostError.withDetails(err.details());
};

const findingText = (ruleId: string, description: string): string =>
	`${description} breaks **${ruleId}** ([rules](${RULES_URL})).`;

const classifyViolations = (
	verdicts: readonly Verdict[],
): readonly [ReviewComment[], string[]] => {
	const inline: ReviewComment[] = [];
	const fileLevel: string[] = [];

	for (const verdict of verdicts) {
		if (verdict.type === "violation") {
			const message = findingText(verdict.ruleId, verdict.description);

			if ("line" in verdict.anchor && typeof verdict.anchor.line === "number") {
				inline.push({
					path: verdict.anchor.file,
					line: verdict.anchor.line,
					side: "RIGHT",
					body: message,
				});
			} else {
				fileLevel.push(`- \`${verdict.anchor.file}\`: ${message}`);
			}
		}
	}

	return [inline, fileLevel];
};

const summaryBody = (
	headSha: string,
	totalRules: number,
	[inline, fileLevel]: readonly [readonly ReviewComment[], readonly string[]],
): string => {
	const totalViolations = inline.length + fileLevel.length;

	if (totalViolations === 0) {
		return `**Verdict: approve**\n\n${totalRules} rules checked at ${headSha} against [the rules](${RULES_URL}): 0 violations.`;
	}

	const header = `**Verdict: request-changes**\n\n${totalRules} rules checked at ${headSha} against [the rules](${RULES_URL}): ${totalViolations} violations.`;

	if (fileLevel.length === 0) {
		return header;
	}

	return `${header}\n\n${fileLevel.join("\n")}`;
};

const reviewEvent = (violationCount: number): "REQUEST_CHANGES" | "APPROVE" => {
	if (violationCount > 0) {
		return "REQUEST_CHANGES";
	}

	return "APPROVE";
};

const buildBody = (
	headSha: string,
	verdicts: readonly Verdict[],
): CreateReviewBody => {
	const findings = classifyViolations(verdicts);
	const [inline, fileLevel] = findings;

	return PullsCreateReviewBody.encode({
		[COMMIT_ID_KEY]: headSha,
		event: reviewEvent(inline.length + fileLevel.length),
		body: summaryBody(headSha, verdicts.length, findings),
		comments: inline,
	});
};

const encode = (
	rawPull: PullRequest,
	verdicts: readonly Verdict[],
): Effect.Effect<CreateReviewBody, HostError> =>
	Effect.try(() =>
		buildBody(PullsGetResponse.decode(rawPull).head.sha, verdicts),
	).pipe(Effect.mapError(hostError));

const decode = (
	posted: Effect.Effect<CreatedReview, Error | HostError | UnknownFormat>,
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
