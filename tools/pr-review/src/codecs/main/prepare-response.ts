import { Effect } from "effect";
import type { z } from "zod";
import { createdDirCodec } from "../../domain/created-dir.ts";
import { HostError } from "../../domain/host-error.ts";
import { HostFailure } from "../../domain/host-failure.ts";
import type { Post } from "../../domain/post.ts";
import { Posted } from "../../domain/posted.ts";
import type { ReviewStatus } from "../../domain/review-status.ts";
import type { Rule } from "../../domain/rule.ts";
import { Session } from "../../domain/session.ts";
import type { SessionFailure } from "../../domain/session-failure.ts";
import {
	Prepare200Response,
	PrepareDefaultResponse,
} from "../../generated/client/review-tool.g.ts";

const ruleIdsOf = (status: ReviewStatus): string[] =>
	status.remaining().map((rule: Rule) => rule.id);

const postingOf = (
	posts: readonly Post[],
): z.infer<typeof Prepare200Response>["posting"] => {
	const states = Prepare200Response.shape.posting.enum;

	if (posts.some((post: Post) => post instanceof Posted)) {
		return states.posted;
	}

	if (posts.some((post: Post) => post instanceof HostError)) {
		return states.failed;
	}

	return states.pending;
};

const failureCode = (
	failure: HostFailure | SessionFailure,
): z.infer<typeof PrepareDefaultResponse>["failure"] => {
	const codes = PrepareDefaultResponse.shape.failure.enum;

	if (failure instanceof HostFailure) {
		return failure.match({
			unknownFormat: () => codes.unknownFormat,
			alreadyReviewed: () => codes.alreadyReviewed,
			tooLarge: () => codes.tooLarge,
			refused: () => codes.refused,
			hostError: () => codes.hostError,
		});
	}

	return failure.match({
		notValid: () => codes.notValid,
		noReview: () => codes.noReview,
		workdirFailed: () => codes.workdirFailed,
		notStarted: () => codes.notStarted,
	});
};

const encodePrepareResponse = (
	result: Effect.Effect<
		{ readonly session: Session; readonly status: ReviewStatus },
		HostFailure | SessionFailure
	>,
): Effect.Effect<
	z.infer<typeof Prepare200Response>,
	z.infer<typeof PrepareDefaultResponse>
> =>
	result.pipe(
		Effect.flatMap(({ session, status }) =>
			createdDirCodec.encode(Session.directoryOf(session)).pipe(
				Effect.map((token: string) =>
					Prepare200Response.encode({
						session: token,
						remaining: ruleIdsOf(status),
						posting: postingOf(status.posts()),
					}),
				),
			),
		),
		Effect.mapError((failure: HostFailure | SessionFailure) =>
			PrepareDefaultResponse.encode({ failure: failureCode(failure) }),
		),
	);

export { encodePrepareResponse };
