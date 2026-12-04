import { Effect } from "effect";
import type { z } from "zod";
import { Back } from "../../domain/back.ts";
import type { NotValid } from "../../domain/not-valid.ts";
import { Probe } from "../../domain/probe.ts";
import { PrevBody } from "../../generated/client/review-tool-probe.g.ts";

const decodePrevRequest = (
	raw: z.output<typeof PrevBody>,
): Effect.Effect<{ readonly probe: Probe; readonly turn: Back }, NotValid> =>
	Effect.succeed({
		probe: Probe.of(PrevBody.decode(raw).probe),
		turn: Back.create(),
	});

export { decodePrevRequest };
