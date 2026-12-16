import { Buffer } from "node:buffer";
import { join } from "node:path";
import { Effect } from "effect";
import type { z } from "zod";
import type { LookupErrorResponse } from "../../domain/errors.ts";
import type { Instructions } from "../../domain/instructions.ts";
import {
	Instructions200Response,
	InstructionsDefaultResponse,
} from "../../generated/client/review-tool-probe.g.ts";
import { ProbeSurface } from "../../generated/domain/domain.g.ts";

const formatContext = (
	context: string,
	directory: string,
	surface: ProbeSurface,
): string => {
	if (surface === ProbeSurface.enum.repo) {
		return `${context}\nRepository: ${join(directory, "repo")}`;
	}

	return context;
};

const presentInstructions = (
	instructions: Instructions,
): z.infer<typeof Instructions200Response> => {
	const [context, usage] = instructions.onTarget(
		([probeId, directory, surface]) => {
			const handle = Buffer.from(`${probeId}\n${directory}`).toString(
				"base64url",
			);
			const formattedUsage = instructions
				.usage()
				.map((line) => line.replaceAll("<probe>", handle));

			return [
				formatContext(instructions.context(), directory, surface),
				formattedUsage,
			] as const;
		},
		() => [instructions.context(), [...instructions.usage()]] as const,
	);

	return Instructions200Response.encode({
		workflow: [...instructions.workflow()],
		context,
		usage: [...usage],
		request: instructions.request(),
	});
};

const encode = (
	result: Effect.Effect<Instructions, LookupErrorResponse>,
): Effect.Effect<
	z.infer<typeof Instructions200Response>,
	z.infer<typeof InstructionsDefaultResponse>
> =>
	result.pipe(
		Effect.map(presentInstructions),
		Effect.mapError((failure: LookupErrorResponse) => {
			const code = failure.match({
				notValid: () => InstructionsDefaultResponse.shape.failure.enum.notValid,
			});
			return failure.onCause({
				present: (err: Error) =>
					InstructionsDefaultResponse.encode({
						failure: code,
						details: err.message,
					}),
				absent: () => InstructionsDefaultResponse.encode({ failure: code }),
			});
		}),
	);

export { encode };
