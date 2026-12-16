import { Effect } from "effect";
import { HostError, type UnknownFormat } from "../../domain/errors.ts";
import type { InlineFinding } from "../../domain/inline-finding.ts";
import { ReviewReport } from "../../domain/review-report.ts";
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
import type { Verdict } from "../../generated/domain/domain.g.ts";

const COMMIT_ID_KEY = "commit_id";

const hostError = (err: Error | HostError | UnknownFormat): HostError => {
	if (err instanceof Error) {
		return HostError.fromCause(err);
	}
	return HostError.withDetails(err.details());
};

const toReviewComment = (
	finding: InlineFinding,
): PullsCreateReviewBodyCommentsItem => ({
	path: finding.file(),
	line: finding.line(),
	side: "RIGHT",
	body: finding.body(),
});

const reviewEvent = (approved: boolean): "REQUEST_CHANGES" | "APPROVE" => {
	if (approved) {
		return "APPROVE";
	}
	return "REQUEST_CHANGES";
};

const buildBody = (
	headSha: string,
	verdicts: readonly Verdict[],
): PullsCreateReviewBody => {
	const report = ReviewReport.of(headSha, verdicts);
	return PullsCreateReviewBodySchema.encode({
		[COMMIT_ID_KEY]: headSha,
		event: reviewEvent(report.approved()),
		body: report.summary(),
		comments: report.inlineFindings().map(toReviewComment),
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
