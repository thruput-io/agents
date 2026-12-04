import { Effect } from "effect";
import type { z } from "zod";
import type { NotValid } from "../../domain/not-valid.ts";
import { Probe } from "../../domain/probe.ts";
import { InstructionsBody } from "../../generated/client/review-tool-probe.g.ts";

const decodeInstructionsRequest = (
	raw: z.output<typeof InstructionsBody>,
): Effect.Effect<Probe, NotValid> =>
	Effect.succeed(Probe.of(InstructionsBody.decode(raw).probe));

export { decodeInstructionsRequest };
