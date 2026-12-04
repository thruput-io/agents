import { Effect } from "effect";
import type { z } from "zod";
import type { NotValid } from "../../domain/not-valid.ts";
import { type Probe, probeCodec } from "../../domain/probe.ts";
import { InstructionsBody } from "../../generated/client/review-tool-probe.g.ts";

const decodeInstructionsRequest = (
	raw: z.output<typeof InstructionsBody>,
): Effect.Effect<Probe, NotValid> =>
	Effect.succeed(probeCodec.decode(InstructionsBody.decode(raw).probe));

export { decodeInstructionsRequest };
