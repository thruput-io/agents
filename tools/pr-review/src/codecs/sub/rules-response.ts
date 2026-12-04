import { Effect, Match } from "effect";
import type { z } from "zod";
import { NoReview } from "../../domain/no-review.ts";
import { NotAcknowledged } from "../../domain/not-acknowledged.ts";
import { NotValid } from "../../domain/not-valid.ts";
import type { Rule } from "../../domain/rule.ts";
import {
	Rules200Response,
	RulesDefaultResponse,
} from "../../generated/client/review-tool-probe.g.ts";

const encodeRulesResponse = (
	result: Effect.Effect<readonly Rule[], NotValid | NoReview | NotAcknowledged>,
): Effect.Effect<
	z.infer<typeof Rules200Response>,
	z.infer<typeof RulesDefaultResponse>
> =>
	result.pipe(
		Effect.mapBoth({
			onSuccess: (rules: readonly Rule[]) =>
				Rules200Response.encode({ rules: [...rules] }),
			onFailure: (failure: NotValid | NoReview | NotAcknowledged) =>
				RulesDefaultResponse.encode(
					Match.value(failure).pipe(
						Match.when(NotValid.is, () => ({
							failure: RulesDefaultResponse.shape.failure.enum.notValid,
						})),
						Match.when(NoReview.is, () => ({
							failure: RulesDefaultResponse.shape.failure.enum.noReview,
						})),
						Match.when(NotAcknowledged.is, () => ({
							failure: RulesDefaultResponse.shape.failure.enum.notAcknowledged,
						})),
						Match.exhaustive,
					),
				),
		}),
	);

export { encodeRulesResponse };
