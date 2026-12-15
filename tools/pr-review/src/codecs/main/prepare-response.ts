import { Effect } from "effect";
import type { z } from "zod";
import type { PrepareErrorResponse } from "../../domain/errors.ts";
import {
	Prepare200Response,
	PrepareDefaultResponse,
} from "../../generated/client/review-tool.g.ts";
import type { Rule } from "../../generated/domain/domain.g.ts";

const failureCode = (
	failure: PrepareErrorResponse,
): z.infer<typeof PrepareDefaultResponse.shape.failure> => {
	const codes = PrepareDefaultResponse.shape.failure.enum;

	return failure.match({
		unknownFormat: () => codes.unknownFormat,
		alreadyReviewed: () => codes.alreadyReviewed,
		tooLarge: () => codes.tooLarge,
		refused: () => codes.refused,
		hostError: () => codes.hostError,
		notValid: () => codes.notValid,
		workdirFailed: () => codes.workdirFailed,
		notStarted: () => codes.notStarted,
	});
};

const encode = (
	result: Effect.Effect<
		readonly [string, readonly Rule[]],
		PrepareErrorResponse
	>,
): Effect.Effect<
	z.infer<typeof Prepare200Response>,
	z.infer<typeof PrepareDefaultResponse>
> =>
	result.pipe(
		Effect.map(([session, remaining]: readonly [string, readonly Rule[]]) =>
			Prepare200Response.encode({
				session,
				remaining: remaining.map((rule: Rule) => rule.id),
				posting: Prepare200Response.shape.posting.enum.pending,
			}),
		),
		Effect.mapError((failure: PrepareErrorResponse) => {
			const detail = failure.details();
			if (detail.length > 0) {
				return PrepareDefaultResponse.encode({
					failure: failureCode(failure),
					details: detail,
				});
			}
			return PrepareDefaultResponse.encode({ failure: failureCode(failure) });
		}),
	);

export { encode };
