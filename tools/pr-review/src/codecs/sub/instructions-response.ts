import { Effect } from "effect";
import type { z } from "zod";
import type { LookupErrorResponse } from "../../domain/errors.ts";
import type { Instructions } from "../../domain/instructions.ts";
import {
	Instructions200Response,
	InstructionsDefaultResponse,
} from "../../generated/client/review-tool-probe.g.ts";

const encode = (
	result: Effect.Effect<Instructions, LookupErrorResponse>,
): Effect.Effect<
	z.infer<typeof Instructions200Response>,
	z.infer<typeof InstructionsDefaultResponse>
> =>
	result.pipe(
		Effect.map((instructions: Instructions) =>
			Instructions200Response.encode({
				workflow: [...instructions.workflow()],
				context: instructions.context(),
				usage: [...instructions.usage()],
				request: instructions.request(),
			}),
		),
		Effect.mapError((failure: LookupErrorResponse) =>
			InstructionsDefaultResponse.encode({
				failure: failure.match({
					notValid: () =>
						InstructionsDefaultResponse.shape.failure.enum.notValid,
				}),
			}),
		),
	);

export { encode };
