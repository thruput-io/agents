import { Effect } from "effect";
import type { z } from "zod";
import type { LookupErrorResponse } from "../../domain/errors.ts";
import type {
	FullContext,
	FullContextTarget,
} from "../../domain/full-context.ts";
import {
	Context200Response,
	ContextDefaultResponse,
} from "../../generated/client/review-tool-probe.g.ts";
import type {
	ContextFile,
	FullContextManifestOutput,
} from "../../generated/domain/domain.g.ts";

const presentContext = (
	context: FullContext,
): z.infer<typeof Context200Response> => {
	const files: ContextFile[] = [];
	const target: FullContextTarget = {
		acceptManifest: (manifest: FullContextManifestOutput): void => {
			files.push(...manifest.files);
		},
	};
	context.deliverTo(target);
	return Context200Response.encode({ files });
};

const encodeFailure = (
	failure: LookupErrorResponse,
): z.infer<typeof ContextDefaultResponse> => {
	const matchCases = {
		notValid: (): z.infer<typeof ContextDefaultResponse.shape.failure> =>
			ContextDefaultResponse.shape.failure.enum.notValid,
	};
	const code = failure.match(matchCases);
	const causeCases = {
		present: (err: Error): z.infer<typeof ContextDefaultResponse> =>
			ContextDefaultResponse.encode({ failure: code, details: err.message }),
		absent: (): z.infer<typeof ContextDefaultResponse> =>
			ContextDefaultResponse.encode({ failure: code }),
	};
	return failure.onCause(causeCases);
};

const encode = (
	result: Effect.Effect<FullContext, LookupErrorResponse>,
): Effect.Effect<
	z.infer<typeof Context200Response>,
	z.infer<typeof ContextDefaultResponse>
> => result.pipe(Effect.map(presentContext), Effect.mapError(encodeFailure));

export { encode };
