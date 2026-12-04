import { accessSync, constants, mkdirSync } from "node:fs";
import { Effect } from "effect";
import type { z } from "zod";
import { type TargetUrl, targetUrlCodec } from "../../domain/target-url.ts";
import { type Workdir, workdirCodec } from "../../domain/workdir.ts";
import { WorkdirFailed } from "../../domain/workdir-failed.ts";
import { PrepareBody } from "../../generated/client/review-tool.g.ts";

const decodePrepareRequest = (
	raw: z.output<typeof PrepareBody>,
): Effect.Effect<
	{ readonly url: TargetUrl; readonly workdir: Workdir },
	WorkdirFailed
> => {
	const { url, workdir } = PrepareBody.decode(raw);
	const targetUrl = targetUrlCodec.decode(url);

	return Effect.try({
		try: (): { readonly url: TargetUrl; readonly workdir: Workdir } => {
			mkdirSync(workdir, { recursive: true });
			accessSync(workdir, constants.W_OK);

			return { url: targetUrl, workdir: workdirCodec.decode(workdir) };
		},
		catch: (): WorkdirFailed => WorkdirFailed.create(),
	});
};

export { decodePrepareRequest };
