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
import type { GitHubText } from "../../generated/adapters/github/graphql.ts";

class GitHubReview {
	private constructor() {
		Object.freeze(this);
	}

	private static eventFor(
		counts: ReturnType<typeof ReviewTemplates.scan>,
	): PullsCreateReviewBodyEvent {
		if (counts[1] === 0) {
			return PullsCreateReviewBodyEvent.APPROVE;
		}
		return PullsCreateReviewBodyEvent.REQUEST_CHANGES;
	}

	private static lineComment(
		target: LineTarget,
		id: GitHubText,
		desc: GitHubText,
	): PullsCreateReviewBodyCommentsItem {
		return {
			path: target.file,
			line: target.line,
			side: "RIGHT",
			body: ReviewTemplates.finding(id, desc),
		};
	}

	static buildBody(
		rawPull: PullRequest,
		review: Review,
	): Effect.Effect<PullsCreateReviewBody, HostError> {
		const commitIdKey = "commit_id";
		const comments: PullsCreateReviewBodyCommentsItem[] = [];
		const fileFindings: GitHubText[] = [];
		const counts = ReviewTemplates.scan(review, [
			(target: LineTarget, id: GitHubText, desc: GitHubText): void => {
				comments.push(GitHubReview.lineComment(target, id, desc));
			},
			(file: GitHubText, id: GitHubText, desc: GitHubText): void => {
				fileFindings.push(ReviewTemplates.fileFinding(file, id, desc));
			},
			(row: object): object => row,
		]);
		return Effect.succeed({
			[commitIdKey]: rawPull.head.sha,
			event: GitHubReview.eventFor(counts),
			body: ReviewTemplates.githubSummary(
				rawPull.head.sha,
				counts,
				fileFindings,
			),
			comments,
		});
	}

	static adoptFailure(
		effect: Effect.Effect<Review, Error | HostError | UnknownFormat>,
	): Effect.Effect<Review, HostError> {
		return Effect.mapError(effect, (err) => HostError.adopt(err));
	}
}

Object.freeze(GitHubReview);

const encode = (
	rawPull: PullRequest,
	review: Review,
): Effect.Effect<PullsCreateReviewBody, HostError> =>
	GitHubReview.buildBody(rawPull, review);

const decode = (
	effect: Effect.Effect<Review, Error | HostError | UnknownFormat>,
): Effect.Effect<Review, HostError> => GitHubReview.adoptFailure(effect);

export { decode, encode };
