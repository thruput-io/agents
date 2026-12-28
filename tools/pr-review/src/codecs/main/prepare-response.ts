import { Effect } from "effect";
import type { z } from "zod";
import type { PrepareErrorResponse } from "../../domain/errors.ts";
import type { Session } from "../../domain/session.ts";
import {
	Prepare200Response,
	PrepareDefaultResponse,
} from "../../generated/client/review-tool.g.ts";

const failureCode = (
	failure: PrepareErrorResponse,
): z.infer<typeof PrepareDefaultResponse.shape.failure> => {
	const codes = PrepareDefaultResponse.shape.failure.enum;

	return failure.match({
		unknownFormat: () => codes.unknownFormat,
		tooLarge: () => codes.tooLarge,
		refused: () => codes.refused,
		hostError: () => codes.hostError,
		notValid: () => codes.notValid,
		workdirFailed: () => codes.workdirFailed,
		notStarted: () => codes.notStarted,
	});
};

const encode = (
	result: Effect.Effect<Session, PrepareErrorResponse>,
): Effect.Effect<
	z.infer<typeof Prepare200Response>,
	z.infer<typeof PrepareDefaultResponse>
> =>
	result.pipe(
		Effect.map((session: Session) =>
			Prepare200Response.encode({
				session: session.directory().format((raw) => raw),
			}),
		),
		Effect.mapError((failure: PrepareErrorResponse) => {
			const code = failureCode(failure);
			return failure.onCause({
				present: (err: Error) =>
					PrepareDefaultResponse.encode({
						failure: code,
						details: err.message,
					}),
				absent: () => PrepareDefaultResponse.encode({ failure: code }),
			});
		}),
	);

export { encode };
