import { Effect } from "effect";
import type { z } from "zod";
import type { DirectoryPath } from "../../domain/directory-path.ts";
import type { StatusErrorResponse } from "../../domain/errors.ts";
import {
	Status200Response,
	StatusDefaultResponse,
} from "../../generated/client/review-tool.g.ts";
import type { Rule } from "../../generated/domain/domain.g.ts";

const encode = (
	result: Effect.Effect<
		readonly [DirectoryPath, readonly Rule[]],
		StatusErrorResponse
	>,
): Effect.Effect<
	z.infer<typeof Status200Response>,
	z.infer<typeof StatusDefaultResponse>
> =>
	result.pipe(
		Effect.map(
			([session, remaining]: readonly [DirectoryPath, readonly Rule[]]) =>
				Status200Response.encode({
					session: session.format((raw) => raw),
					remaining: remaining.map((rule: Rule) => rule.id),
				}),
		),
		Effect.mapError((failure: StatusErrorResponse) => {
			const code = failure.match({
				notValid: () => StatusDefaultResponse.shape.failure.enum.notValid,
			});
			return failure.onCause({
				present: (err: Error) =>
					StatusDefaultResponse.encode({ failure: code, details: err.message }),
				absent: () => StatusDefaultResponse.encode({ failure: code }),
			});
		}),
	);

export { encode };
