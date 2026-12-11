import { Effect } from "effect";
import type { z } from "zod";
import type { DefineErrorResponse } from "../../domain/errors.ts";
import {
	Define200Response,
	DefineDefaultResponse,
	type DefinitionText,
} from "../../generated/client/review-tool-probe.g.ts";

const encode = (
	result: Effect.Effect<DefinitionText, DefineErrorResponse>,
): Effect.Effect<
	z.infer<typeof Define200Response>,
	z.infer<typeof DefineDefaultResponse>
> =>
	result.pipe(
		Effect.map((definition: DefinitionText) =>
			Define200Response.encode(definition),
		),
		Effect.mapError((failure: DefineErrorResponse) =>
			DefineDefaultResponse.encode({
				failure: failure.match({
					notValid: () => DefineDefaultResponse.shape.failure.enum.notValid,
					notDefined: () => DefineDefaultResponse.shape.failure.enum.notDefined,
				}),
			}),
		),
	);

export { encode };
