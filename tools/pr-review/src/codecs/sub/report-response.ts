import { Effect } from "effect";
import type { z } from "zod";
import type { ReportErrorResponse } from "../../domain/errors.ts";
import { Instructions } from "../../domain/instructions.ts";
import type { ProbeStanding } from "../../domain/probe-standing.ts";
import {
	type Instructions200Response,
	type InstructionsDefaultResponse,
	Report200Response,
	ReportDefaultResponse,
} from "../../generated/client/review-tool-probe.g.ts";
import type { Rule } from "../../generated/domain/domain.g.ts";
import { encode as encodeInstructions } from "./instructions-response.ts";

const statusLine = (standing: ProbeStanding): string =>
	`${standing.completed()}/${standing.total()} verdicts, time left : ${standing.secondsRemaining()} seconds`;

const encodeReportFailure = (
	failure: ReportErrorResponse,
): z.infer<typeof ReportDefaultResponse> => {
	const codes = ReportDefaultResponse.options[1].shape.failure.enum;
	const code = failure.match({
		notValid: () => codes.notValid,
		notAcknowledged: () => codes.notAcknowledged,
		notAssigned: () => codes.notAssigned,
	});
	return failure.onCause({
		present: (err: Error) =>
			ReportDefaultResponse.encode({ failure: code, details: err.message }),
		absent: () => ReportDefaultResponse.encode({ failure: code }),
	});
};

const encodeReportRefusal = (
	refused: Instructions | ReportErrorResponse,
): Effect.Effect<never, z.infer<typeof ReportDefaultResponse>> => {
	if (refused instanceof Instructions) {
		return encodeInstructions(Effect.succeed(refused)).pipe(
			Effect.matchEffect({
				onSuccess: (instructions: z.infer<typeof Instructions200Response>) =>
					Effect.fail(ReportDefaultResponse.encode(instructions)),
				onFailure: (failure: z.infer<typeof InstructionsDefaultResponse>) =>
					Effect.fail(ReportDefaultResponse.encode(failure)),
			}),
		);
	}

	return Effect.fail(encodeReportFailure(refused));
};

const encode = (
	result: Effect.Effect<ProbeStanding, Instructions | ReportErrorResponse>,
): Effect.Effect<
	z.infer<typeof Report200Response>,
	z.infer<typeof ReportDefaultResponse>
> =>
	result.pipe(
		Effect.map((standing: ProbeStanding) =>
			Report200Response.encode({
				remaining: standing.remaining().map((rule: Rule) => rule.id),
				status: statusLine(standing),
			}),
		),
		Effect.catch(encodeReportRefusal),
	);

export { encode };
