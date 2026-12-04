import { Effect, Match } from "effect";
import type { z } from "zod";
import { Definition } from "../../domain/definition.ts";
import { NoReview } from "../../domain/no-review.ts";
import { NotDefined } from "../../domain/not-defined.ts";
import { NotValid } from "../../domain/not-valid.ts";
import {
	Define200Response,
	DefineDefaultResponse,
} from "../../generated/client/review-tool-probe.g.ts";

const decodeDefinitionText = (
	raw: z.output<typeof Define200Response>,
): Definition => Definition.of(Define200Response.decode(raw));

const encodeDefineResponse = (
	result: Effect.Effect<Definition, NotValid | NoReview | NotDefined>,
): Effect.Effect<
	z.infer<typeof Define200Response>,
	z.infer<typeof DefineDefaultResponse>
> =>
	result.pipe(
		Effect.map((definition: Definition) =>
			Define200Response.encode(definition.text),
		),
		Effect.mapError((failure: NotValid | NoReview | NotDefined) =>
			DefineDefaultResponse.encode(
				Match.value(failure).pipe(
					Match.when(NotValid.is, () => ({
						failure: DefineDefaultResponse.shape.failure.enum.notValid,
					})),
					Match.when(NoReview.is, () => ({
						failure: DefineDefaultResponse.shape.failure.enum.noReview,
					})),
					Match.when(NotDefined.is, () => ({
						failure: DefineDefaultResponse.shape.failure.enum.notDefined,
					})),
					Match.exhaustive,
				),
			),
		),
	);

export { decodeDefinitionText, encodeDefineResponse };
