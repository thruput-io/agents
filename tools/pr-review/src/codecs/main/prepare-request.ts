import { accessSync, constants, mkdirSync } from "node:fs";
import { Effect } from "effect";
import type { z } from "zod";
import { TargetUrl } from "../../domain/target-url.ts";
import { Workdir } from "../../domain/workdir.ts";
import { WorkdirFailed } from "../../domain/workdir-failed.ts";
import { PrepareBody } from "../../generated/client/review-tool.g.ts";

const decodePrepareRequest = (
	raw: z.output<typeof PrepareBody>,
): Effect.Effect<
	{ readonly url: TargetUrl; readonly workdir: Workdir },
	WorkdirFailed
> => {
	const { url, workdir } = PrepareBody.decode(raw);
	const targetUrl = TargetUrl.of(url);

	return Effect.try({
		try: (): { readonly url: TargetUrl; readonly workdir: Workdir } => {
			mkdirSync(workdir, { recursive: true });
			accessSync(workdir, constants.W_OK);

			return { url: targetUrl, workdir: Workdir.of(workdir) };
		},
		catch: (): WorkdirFailed => WorkdirFailed.create(),
	});
};

export { decodePrepareRequest };
