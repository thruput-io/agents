import { Effect } from "effect";
import { ReviewTemplates } from "../../adapters/shared/review-templates.ts";
import type { HostError } from "../../domain/errors.ts";
import type { LineViolation, Review } from "../../domain/review.ts";
import {
	type PullRequest,
	type PullsCreateReviewBody,
	type PullsCreateReviewBodyCommentsItem,
	PullsCreateReviewBodyEvent,
} from "../../generated/adapters/github/client.g.ts";

const COMMIT_ID_KEY = "commit_id";

const toComment = ([
	ruleId,
	anchor,
	description,
]: LineViolation): PullsCreateReviewBodyCommentsItem =>
	anchor.format(({ file, line }) => ({
		path: file,
		line,
		side: "RIGHT",
		body: ReviewTemplates.finding(ruleId, description),
	}));

const encode = (
	rawPull: PullRequest,
	review: Review,
): Effect.Effect<PullsCreateReviewBody, HostError> =>
	Effect.succeed({
		[COMMIT_ID_KEY]: rawPull.head.sha,
		event: review.outcome({
			approve: () => PullsCreateReviewBodyEvent.APPROVE,
			requestChanges: () => PullsCreateReviewBodyEvent.REQUEST_CHANGES,
		}),
		body: ReviewTemplates.githubSummary(rawPull.head.sha, review),
		comments: review.lineViolations().map(toComment),
	});

export { encode };
