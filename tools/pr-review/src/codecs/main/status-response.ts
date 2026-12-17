import { Effect } from "effect";
import type { z } from "zod";
import type { DirectoryPath } from "../../domain/directory-path.ts";
import type { StatusErrorResponse } from "../../domain/errors.ts";
import type { Posting } from "../../domain/posting.ts";
import {
	Status200Response,
	StatusDefaultResponse,
} from "../../generated/client/review-tool.g.ts";
import type { Rule } from "../../generated/domain/domain.g.ts";

const wirePosting = (
	posting: Posting,
): z.infer<typeof Status200Response.shape.posting> => {
	const states = Status200Response.shape.posting.enum;
	return posting.match({
		pending: () => states.pending,
		posted: () => states.posted,
		failed: () => states.failed,
	});
};

const encode = (
	result: Effect.Effect<
		readonly [DirectoryPath, readonly Rule[], Posting],
		StatusErrorResponse
	>,
): Effect.Effect<
	z.infer<typeof Status200Response>,
	z.infer<typeof StatusDefaultResponse>
> =>
	result.pipe(
		Effect.map(
			([session, remaining, posting]: readonly [
				DirectoryPath,
				readonly Rule[],
				Posting,
			]) =>
				Status200Response.encode({
					session: session.format((raw) => raw),
					remaining: remaining.map((rule: Rule) => rule.id),
					posting: wirePosting(posting),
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
