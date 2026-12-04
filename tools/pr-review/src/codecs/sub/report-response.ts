import { Effect, Match } from "effect";
import type { z } from "zod";
import { Instructions } from "../../domain/instructions.ts";
import { NoReview } from "../../domain/no-review.ts";
import { NotAcknowledged } from "../../domain/not-acknowledged.ts";
import { NotAssigned } from "../../domain/not-assigned.ts";
import { NotValid } from "../../domain/not-valid.ts";
import type { Rule } from "../../domain/rule.ts";
import {
	type Instructions200Response,
	type InstructionsDefaultResponse,
	Report200Response,
	ReportDefaultResponse,
} from "../../generated/client/review-tool-probe.g.ts";
import { encodeInstructionsResponse } from "./instructions-response.ts";

const encodeReportFailure = (
	failure: NotValid | NoReview | NotAcknowledged | NotAssigned,
): z.infer<typeof ReportDefaultResponse> =>
	ReportDefaultResponse.encode(
		Match.value(failure).pipe(
			Match.when(NotValid.is, () => ({
				failure: ReportDefaultResponse.options[1].shape.failure.enum.notValid,
			})),
			Match.when(NoReview.is, () => ({
				failure: ReportDefaultResponse.options[1].shape.failure.enum.noReview,
			})),
			Match.when(NotAcknowledged.is, () => ({
				failure:
					ReportDefaultResponse.options[1].shape.failure.enum.notAcknowledged,
			})),
			Match.when(NotAssigned.is, () => ({
				failure:
					ReportDefaultResponse.options[1].shape.failure.enum.notAssigned,
			})),
			Match.exhaustive,
		),
	);

const encodeReportRefusal = (
	refused: Instructions | NotValid | NoReview | NotAcknowledged | NotAssigned,
): Effect.Effect<never, z.infer<typeof ReportDefaultResponse>> => {
	if (refused instanceof Instructions) {
		return encodeInstructionsResponse(Effect.succeed(refused)).pipe(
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

const encodeReportResponse = (
	result: Effect.Effect<
		readonly Rule[],
		Instructions | NotValid | NoReview | NotAcknowledged | NotAssigned
	>,
): Effect.Effect<
	z.infer<typeof Report200Response>,
	z.infer<typeof ReportDefaultResponse>
> =>
	result.pipe(
		Effect.map((remaining: readonly Rule[]) =>
			Report200Response.encode({
				remaining: remaining.map((rule: Rule) => rule.id),
			}),
		),
		Effect.catch(encodeReportRefusal),
	);

export { encodeReportResponse };
