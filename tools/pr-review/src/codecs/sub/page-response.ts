import { Effect } from "effect";
import type { z } from "zod";
import type { Anchor } from "../../domain/anchor.ts";
import type { PageErrorResponse } from "../../domain/errors.ts";
import type { PageStanding } from "../../domain/pages.ts";
import type { SurfaceHunk } from "../../domain/surface-hunk.ts";
import {
	Page200Response,
	PageDefaultResponse,
} from "../../generated/client/review-tool-probe.g.ts";

type WireFragment = z.input<typeof Page200Response.shape.fragments.element>;

const encodeHunk = (hunk: SurfaceHunk): WireFragment => {
	const [surfaceOpt, contextOpt] =
		Page200Response.shape.fragments.element.options;
	const surfaceLines: { idToReportViolationOn: string; text: string }[] = [];
	const contextLines: string[] = [];

	for (const line of hunk.lines()) {
		line.fold<void>({
			added: (anchor: Anchor, text: string) => {
				surfaceLines.push({ idToReportViolationOn: anchor.location(), text });
			},
			removed: () => undefined,
			context: (_b: Anchor, _h: Anchor, text: string) => {
				contextLines.push(text);
			},
		});
	}

	if (surfaceLines.length > 0) {
		return {
			kind: surfaceOpt.shape.kind.value,
			side: surfaceOpt.shape.side.value,
			lines: surfaceLines,
		};
	}

	return { kind: contextOpt.shape.kind.value, lines: contextLines };
};

const encode = (
	result: Effect.Effect<PageStanding, PageErrorResponse>,
): Effect.Effect<
	z.infer<typeof Page200Response>,
	z.infer<typeof PageDefaultResponse>
> =>
	result.pipe(
		Effect.map(([steps, total, page]: PageStanding) =>
			Page200Response.encode({
				page: steps.length,
				total: total.length,
				path: page.path(),
				fragments: page.hunks().map(encodeHunk),
			}),
		),
		Effect.mapError((failure: PageErrorResponse) =>
			PageDefaultResponse.encode({
				failure: failure.match({
					notValid: () => PageDefaultResponse.shape.failure.enum.notValid,
					notAcknowledged: () =>
						PageDefaultResponse.shape.failure.enum.notAcknowledged,
					noPage: () => PageDefaultResponse.shape.failure.enum.noPage,
				}),
			}),
		),
	);

export { encode };
