import { Effect } from "effect";
import {
	type LineTarget,
	ReviewTemplates,
} from "../../adapters/shared/review-templates.ts";
import { HostError, type UnknownFormat } from "../../domain/errors.ts";
import type { Review } from "../../domain/review.ts";
import {
	type PullRequest,
	type PullsCreateReviewBody,
	type PullsCreateReviewBodyCommentsItem,
	PullsCreateReviewBodyEvent,
} from "../../generated/adapters/github/client.g.ts";

const COMMIT_ID_KEY = "commit_id";

const eventFor = (violations: number): PullsCreateReviewBodyEvent => {
	if (violations === 0) {
		return PullsCreateReviewBodyEvent.APPROVE;
	}
	return PullsCreateReviewBodyEvent.REQUEST_CHANGES;
};

const encode = (
	rawPull: PullRequest,
	review: Review,
): Effect.Effect<PullsCreateReviewBody, HostError> => {
	const comments: PullsCreateReviewBodyCommentsItem[] = [];
	const fileFindings: string[] = [];
	const counts = ReviewTemplates.scan(review, [
		(target: LineTarget, id: string, desc: string): void => {
			comments.push({
				path: target.file,
				line: target.line,
				side: "RIGHT",
				body: ReviewTemplates.finding(id, desc),
			});
		},
		(file: string, id: string, desc: string): void => {
			fileFindings.push(ReviewTemplates.fileFinding(file, id, desc));
		},
		(): boolean => false,
	]);
	return Effect.succeed({
		[COMMIT_ID_KEY]: rawPull.head.sha,
		event: eventFor(counts[1]),
		body: ReviewTemplates.githubSummary(rawPull.head.sha, counts, fileFindings),
		comments,
	});
};

const decode = <A>(
	effect: Effect.Effect<A, Error | HostError | UnknownFormat>,
): Effect.Effect<A, HostError> =>
	Effect.mapError(effect, (err) => HostError.adopt(err));

export { decode, encode };
