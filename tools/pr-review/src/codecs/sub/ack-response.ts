import { Effect } from "effect";
import type { z } from "zod";
import { Instructions } from "../../domain/instructions.ts";
import type { NoReview } from "../../domain/no-review.ts";
import type { NotValid } from "../../domain/not-valid.ts";
import type { Rule } from "../../domain/rule.ts";
import {
	Ack200Response,
	AckDefaultResponse,
	type Instructions200Response,
	type InstructionsDefaultResponse,
} from "../../generated/client/review-tool-probe.g.ts";
import { encodeInstructionsResponse } from "./instructions-response.ts";

const instructionsOrFailure = (
	refused: Instructions | NotValid | NoReview,
): Effect.Effect<
	z.infer<typeof Instructions200Response>,
	z.infer<typeof InstructionsDefaultResponse>
> => {
	if (refused instanceof Instructions) {
		return encodeInstructionsResponse(Effect.succeed(refused));
	}

	return encodeInstructionsResponse(Effect.fail(refused));
};

const encodeAckRefusal = (
	refused: Instructions | NotValid | NoReview,
): Effect.Effect<never, z.infer<typeof AckDefaultResponse>> =>
	instructionsOrFailure(refused).pipe(
		Effect.matchEffect({
			onSuccess: (instructions: z.infer<typeof Instructions200Response>) =>
				Effect.fail(AckDefaultResponse.encode(instructions)),
			onFailure: (failure: z.infer<typeof InstructionsDefaultResponse>) =>
				Effect.fail(AckDefaultResponse.encode(failure)),
		}),
	);

const encodeAckResponse = (
	result: Effect.Effect<readonly Rule[], Instructions | NotValid | NoReview>,
): Effect.Effect<
	z.infer<typeof Ack200Response>,
	z.infer<typeof AckDefaultResponse>
> =>
	result.pipe(
		Effect.map((remaining: readonly Rule[]) =>
			Ack200Response.encode({
				remaining: remaining.map((rule: Rule) => rule.id),
			}),
		),
		Effect.catch(encodeAckRefusal),
	);

export { encodeAckResponse };
