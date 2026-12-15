import { Effect } from "effect";
import type { z } from "zod";
import type { StatusErrorResponse } from "../../domain/errors.ts";
import {
	Status200Response,
	StatusDefaultResponse,
} from "../../generated/client/review-tool.g.ts";
import type { Rule } from "../../generated/domain/domain.g.ts";

const postingFor = (
	remaining: readonly Rule[],
): z.infer<typeof Status200Response.shape.posting> => {
	if (remaining.length === 0) {
		return Status200Response.shape.posting.enum.posted;
	}

	return Status200Response.shape.posting.enum.pending;
};

const encode = (
	result: Effect.Effect<
		readonly [string, readonly Rule[]],
		StatusErrorResponse
	>,
): Effect.Effect<
	z.infer<typeof Status200Response>,
	z.infer<typeof StatusDefaultResponse>
> =>
	result.pipe(
		Effect.map(([session, remaining]: readonly [string, readonly Rule[]]) =>
			Status200Response.encode({
				session,
				remaining: remaining.map((rule: Rule) => rule.id),
				posting: postingFor(remaining),
			}),
		),
		Effect.mapError((failure: StatusErrorResponse) => {
			const code = failure.match({
				notValid: () => StatusDefaultResponse.shape.failure.enum.notValid,
			});
			const details = failure.details();
			if (details.length > 0) {
				return StatusDefaultResponse.encode({ failure: code, details });
			}
			return StatusDefaultResponse.encode({ failure: code });
		}),
	);

export { encode };
