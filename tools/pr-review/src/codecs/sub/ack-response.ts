import { Effect } from "effect";
import type { z } from "zod";
import type { NotValid } from "../../domain/errors.ts";
import { Instructions } from "../../domain/instructions.ts";
import {
	Ack200Response,
	AckDefaultResponse,
	type Instructions200Response,
	type InstructionsDefaultResponse,
} from "../../generated/client/review-tool-probe.g.ts";
import type { Rule } from "../../generated/domain/domain.g.ts";
import { encode as encodeInstructions } from "./instructions-response.ts";

const instructionsOrFailure = (
	refused: Instructions | NotValid,
): Effect.Effect<
	z.infer<typeof Instructions200Response>,
	z.infer<typeof InstructionsDefaultResponse>
> => {
	if (refused instanceof Instructions) {
		return encodeInstructions(Effect.succeed(refused));
	}

	return encodeInstructions(Effect.fail(refused));
};

const encodeAckRefusal = (
	refused: Instructions | NotValid,
): Effect.Effect<never, z.infer<typeof AckDefaultResponse>> =>
	instructionsOrFailure(refused).pipe(
		Effect.matchEffect({
			onSuccess: (instructions: z.infer<typeof Instructions200Response>) =>
				Effect.fail(AckDefaultResponse.encode(instructions)),
			onFailure: (failure: z.infer<typeof InstructionsDefaultResponse>) =>
				Effect.fail(AckDefaultResponse.encode(failure)),
		}),
	);

const encode = (
	result: Effect.Effect<readonly Rule[], Instructions | NotValid>,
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

export { encode };
