import { Effect } from "effect";
import type { z } from "zod";
import type { Anchor } from "../../domain/anchor.ts";
import type { PageErrorResponse } from "../../domain/errors.ts";
import type { PageView } from "../../domain/page-view.ts";
import type { SurfaceHunk } from "../../domain/surface-hunk.ts";
import type { SurfaceLine } from "../../domain/surface-line.ts";
import {
	Page200Response,
	PageDefaultResponse,
} from "../../generated/client/review-tool-probe.g.ts";

const encodeLine = (
	line: SurfaceLine,
): z.input<typeof Page200Response.shape.hunks.element.shape.lines.element> => {
	const [added, removed, context] =
		Page200Response.shape.hunks.element.shape.lines.element.options;
	return line.fold<
		z.input<typeof Page200Response.shape.hunks.element.shape.lines.element>
	>({
		added: (anchor: Anchor, text: z.input<typeof added.shape.text>) => ({
			kind: added.shape.kind.value,
			anchor: anchor.location(),
			text,
		}),
		removed: (anchor: Anchor, text: z.input<typeof removed.shape.text>) => ({
			kind: removed.shape.kind.value,
			anchor: anchor.location(),
			text,
		}),
		context: (
			baseAnchor: Anchor,
			headAnchor: Anchor,
			text: z.input<typeof context.shape.text>,
		) => ({
			kind: context.shape.kind.value,
			baseAnchor: baseAnchor.location(),
			headAnchor: headAnchor.location(),
			text,
		}),
	});
};

const encodeHunk = (
	hunk: SurfaceHunk,
): z.input<typeof Page200Response.shape.hunks.element> => ({
	lines: hunk.lines().map(encodeLine),
});

const encode = (
	result: Effect.Effect<PageView, PageErrorResponse>,
): Effect.Effect<
	z.infer<typeof Page200Response>,
	z.infer<typeof PageDefaultResponse>
> =>
	result.pipe(
		Effect.map((view: PageView) =>
			Page200Response.encode({
				page: view.steps().length,
				total: view.total().length,
				path: view.page().path(),
				hunks: view.page().hunks().map(encodeHunk),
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
