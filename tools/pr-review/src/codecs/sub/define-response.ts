import { Effect } from "effect";
import type { z } from "zod";
import type { DefineErrorResponse } from "../../domain/errors.ts";
import type { GovernanceEntry } from "../../domain/term.ts";
import {
	Define200Response,
	DefineDefaultResponse,
} from "../../generated/client/review-tool-probe.g.ts";

const formatEntry = (entry: GovernanceEntry): string => {
	if ("specification" in entry) {
		if ("parent" in entry && entry.parent !== undefined) {
			return `Parent: ${entry.parent}\n\n${entry.specification}`;
		}
		return entry.specification;
	}
	if ("parent" in entry) {
		return `Parent: ${entry.parent}\n\n${entry.body}`;
	}
	return entry.body;
};

const encode = (
	result: Effect.Effect<GovernanceEntry, DefineErrorResponse>,
): Effect.Effect<
	z.infer<typeof Define200Response>,
	z.infer<typeof DefineDefaultResponse>
> =>
	result.pipe(
		Effect.map((entry: GovernanceEntry) =>
			Define200Response.encode(formatEntry(entry)),
		),
		Effect.mapError((failure: DefineErrorResponse) => {
			const code = failure.match({
				notValid: () => DefineDefaultResponse.shape.failure.enum.notValid,
				notDefined: () => DefineDefaultResponse.shape.failure.enum.notDefined,
			});
			return failure.onCause({
				present: (err: Error) =>
					DefineDefaultResponse.encode({ failure: code, details: err.message }),
				absent: () => DefineDefaultResponse.encode({ failure: code }),
			});
		}),
	);

export { encode };
