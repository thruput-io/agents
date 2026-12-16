import { Effect } from "effect";
import type { z } from "zod";
import type { GatedErrorResponse } from "../../domain/errors.ts";
import {
	Rules200Response,
	RulesDefaultResponse,
} from "../../generated/client/review-tool-probe.g.ts";
import type { Rule } from "../../generated/domain/domain.g.ts";

const encode = (
	result: Effect.Effect<readonly Rule[], GatedErrorResponse>,
): Effect.Effect<
	z.infer<typeof Rules200Response>,
	z.infer<typeof RulesDefaultResponse>
> =>
	result.pipe(
		Effect.mapBoth({
			onSuccess: (rules: readonly Rule[]) =>
				Rules200Response.encode({ rules: [...rules] }),
			onFailure: (failure: GatedErrorResponse) => {
				const code = failure.match({
					notValid: () => RulesDefaultResponse.shape.failure.enum.notValid,
					notAcknowledged: () =>
						RulesDefaultResponse.shape.failure.enum.notAcknowledged,
				});
				return failure.onCause({
					present: (err: Error) =>
						RulesDefaultResponse.encode({
							failure: code,
							details: err.message,
						}),
					absent: () => RulesDefaultResponse.encode({ failure: code }),
				});
			},
		}),
	);

export { encode };
