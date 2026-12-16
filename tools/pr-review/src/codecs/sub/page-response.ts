import { Effect } from "effect";
import type { z } from "zod";
import type { PageErrorResponse } from "../../domain/errors.ts";
import type { PageStanding } from "../../domain/pages.ts";
import { Surface } from "../../domain/surface.ts";
import {
	Page200Response,
	PageDefaultResponse,
} from "../../generated/client/review-tool-probe.g.ts";

const encode = (
	result: Effect.Effect<PageStanding, PageErrorResponse>,
): Effect.Effect<
	z.infer<typeof Page200Response>,
	z.infer<typeof PageDefaultResponse>
> =>
	result.pipe(
		Effect.map(([steps, total, surface]: PageStanding) => {
			const file = Surface.shapeOf(surface);

			return Page200Response.encode({
				page: steps.length,
				total: total.length,
				path: file.path,
				fragments: file.fragments,
			});
		}),
		Effect.mapError((failure: PageErrorResponse) => {
			const code = failure.match({
				notValid: () => PageDefaultResponse.shape.failure.enum.notValid,
				notAcknowledged: () =>
					PageDefaultResponse.shape.failure.enum.notAcknowledged,
				noPage: () => PageDefaultResponse.shape.failure.enum.noPage,
			});
			return failure.onCause({
				present: (err: Error) =>
					PageDefaultResponse.encode({ failure: code, details: err.message }),
				absent: () => PageDefaultResponse.encode({ failure: code }),
			});
		}),
	);

export { encode };
