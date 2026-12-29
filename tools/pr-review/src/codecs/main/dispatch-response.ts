import { resolve } from "node:path";
import { Effect } from "effect";
import type { z } from "zod";
import type { DispatchErrorResponse } from "../../domain/errors.ts";
import type { Session } from "../../domain/session.ts";
import {
	Dispatch200Response,
	DispatchDefaultResponse,
} from "../../generated/client/review-tool.g.ts";

const failureCode = (
	failure: DispatchErrorResponse,
): z.infer<typeof DispatchDefaultResponse.shape.failure> => {
	const codes = DispatchDefaultResponse.shape.failure.enum;
	const cases = {
		notValid: (): z.infer<typeof DispatchDefaultResponse.shape.failure> =>
			codes.notValid,
		notStarted: (): z.infer<typeof DispatchDefaultResponse.shape.failure> =>
			codes.notStarted,
	};
	return failure.match(cases);
};

const encodeFailure = (
	failure: DispatchErrorResponse,
): z.infer<typeof DispatchDefaultResponse> => {
	const code = failureCode(failure);
	const causeCases = {
		present: (err: Error): z.infer<typeof DispatchDefaultResponse> =>
			DispatchDefaultResponse.encode({ failure: code, details: err.message }),
		absent: (): z.infer<typeof DispatchDefaultResponse> =>
			DispatchDefaultResponse.encode({ failure: code }),
	};
	return failure.onCause(causeCases);
};

const encode = (
	result: Effect.Effect<Session, DispatchErrorResponse>,
): Effect.Effect<
	z.infer<typeof Dispatch200Response>,
	z.infer<typeof DispatchDefaultResponse>
> =>
	result.pipe(
		Effect.map((session: Session) =>
			Dispatch200Response.encode({
				session: session.directory().format((rawPath) => resolve(rawPath)),
			}),
		),
		Effect.mapError(encodeFailure),
	);

export { encode };
