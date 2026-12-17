import { Effect } from "effect";
import type { z } from "zod";
import type { DirectoryPath } from "../../domain/directory-path.ts";
import type { LookupErrorResponse } from "../../domain/errors.ts";
import type { Instructions } from "../../domain/instructions.ts";
import {
	Instructions200Response,
	InstructionsDefaultResponse,
} from "../../generated/client/review-tool-probe.g.ts";
import { ProbeSurface } from "../../generated/domain/domain.g.ts";

const formatContext = (
	context: string,
	directory: DirectoryPath,
	surface: ProbeSurface,
): string => {
	if (surface === ProbeSurface.enum.repo) {
		return directory
			.child("repo")
			.format((repoPath) => `${context}\nRepository: ${repoPath}`);
	}

	return context;
};

const presentInstructions = (
	instructions: Instructions,
): z.infer<typeof Instructions200Response> => {
	const context = instructions.onTarget(
		([, directory, surface]) =>
			formatContext(instructions.context(), directory, surface),
		() => instructions.context(),
	);

	return Instructions200Response.encode({
		workflow: [...instructions.workflow()],
		context,
		usage: [...instructions.usage()],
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
