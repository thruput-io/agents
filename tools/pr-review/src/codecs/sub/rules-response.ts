import { Effect } from "effect";
import type { z } from "zod";
import type { NotValid } from "../../domain/errors.ts";
import {
	InstructionsDefaultResponse,
	Rules200Response,
} from "../../generated/client/review-tool-probe.g.ts";
import type { Rule } from "../../generated/domain/domain.g.ts";

const encodeFailure = (
	failure: NotValid,
): z.infer<typeof InstructionsDefaultResponse> => {
	const code = InstructionsDefaultResponse.shape.failure.enum.notValid;
	return failure.onCause({
		absent: () => InstructionsDefaultResponse.encode({ failure: code }),
		present: (err: Error) =>
			InstructionsDefaultResponse.encode({
				failure: code,
				details: err.message,
			}),
	});
};

const encode = (
	result: Effect.Effect<readonly Rule[], NotValid>,
): Effect.Effect<
	z.infer<typeof Rules200Response>,
	z.infer<typeof InstructionsDefaultResponse>
> =>
	Effect.mapBoth(result, {
		onSuccess: (rules: readonly Rule[]) =>
			Rules200Response.encode({ rules: [...rules] }),
		onFailure: encodeFailure,
	});

export { encode };
