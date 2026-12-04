import { Effect, Match } from "effect";
import type { z } from "zod";
import { NoPage } from "../../domain/no-page.ts";
import { NoReview } from "../../domain/no-review.ts";
import { NotAcknowledged } from "../../domain/not-acknowledged.ts";
import { NotValid } from "../../domain/not-valid.ts";
import { pageCodec } from "../../domain/page.ts";
import type { PageView } from "../../domain/page-view.ts";
import {
	Next200Response,
	NextDefaultResponse,
} from "../../generated/client/review-tool-probe.g.ts";

const encodeNextResponse = (
	result: Effect.Effect<
		PageView,
		NotValid | NoReview | NotAcknowledged | NoPage
	>,
): Effect.Effect<
	z.infer<typeof Next200Response>,
	z.infer<typeof NextDefaultResponse>
> =>
	result.pipe(
		Effect.flatMap((view: PageView) =>
			pageCodec.encode(view.page()).pipe(
				Effect.map((content) =>
					Next200Response.encode({
						page: view.steps().length,
						total: view.pages().length,
						content,
					}),
				),
			),
		),
		Effect.mapError((failure) =>
			NextDefaultResponse.encode(
				Match.value(failure).pipe(
					Match.when(NotValid.is, () => ({
						failure: NextDefaultResponse.shape.failure.enum.notValid,
					})),
					Match.when(NoReview.is, () => ({
						failure: NextDefaultResponse.shape.failure.enum.noReview,
					})),
					Match.when(NotAcknowledged.is, () => ({
						failure: NextDefaultResponse.shape.failure.enum.notAcknowledged,
					})),
					Match.when(NoPage.is, () => ({
						failure: NextDefaultResponse.shape.failure.enum.noPage,
					})),
					Match.exhaustive,
				),
			),
		),
	);

export { encodeNextResponse };
