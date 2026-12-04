import { Effect, Match } from "effect";
import type { z } from "zod";
import { createdDirCodec } from "../../domain/created-dir.ts";
import { HostError } from "../../domain/host-error.ts";
import { NoReview } from "../../domain/no-review.ts";
import { NotValid } from "../../domain/not-valid.ts";
import type { Post } from "../../domain/post.ts";
import { Posted } from "../../domain/posted.ts";
import type { ReviewStatus } from "../../domain/review-status.ts";
import type { Rule } from "../../domain/rule.ts";
import { Session } from "../../domain/session.ts";
import {
	Status200Response,
	StatusDefaultResponse,
} from "../../generated/client/review-tool.g.ts";

const ruleIdsOf = (status: ReviewStatus): string[] =>
	status.remaining().map((rule: Rule) => rule.id);

const postingOf = (
	posts: readonly Post[],
): z.infer<typeof Status200Response>["posting"] => {
	const states = Status200Response.shape.posting.enum;

	if (posts.some((post: Post) => post instanceof Posted)) {
		return states.posted;
	}

	if (posts.some((post: Post) => post instanceof HostError)) {
		return states.failed;
	}

	return states.pending;
};

const encodeStatusResponse = (
	result: Effect.Effect<
		{ readonly session: Session; readonly status: ReviewStatus },
		NotValid | NoReview
	>,
): Effect.Effect<
	z.infer<typeof Status200Response>,
	z.infer<typeof StatusDefaultResponse>
> =>
	result.pipe(
		Effect.flatMap(({ session, status }) =>
			createdDirCodec.encode(Session.directoryOf(session)).pipe(
				Effect.map((token: string) =>
					Status200Response.encode({
						session: token,
						remaining: ruleIdsOf(status),
						posting: postingOf(status.posts()),
					}),
				),
			),
		),
		Effect.mapError((failure: NotValid | NoReview) =>
			StatusDefaultResponse.encode(
				Match.value(failure).pipe(
					Match.when(NotValid.is, () => ({
						failure: StatusDefaultResponse.shape.failure.enum.notValid,
					})),
					Match.when(NoReview.is, () => ({
						failure: StatusDefaultResponse.shape.failure.enum.noReview,
					})),
					Match.exhaustive,
				),
			),
		),
	);

const notValid = (): NotValid => NotValid.create();

export { encodeStatusResponse, notValid };
