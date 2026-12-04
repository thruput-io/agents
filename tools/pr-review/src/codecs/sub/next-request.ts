import { Effect } from "effect";
import type { z } from "zod";
import { Forward } from "../../domain/forward.ts";
import type { NotValid } from "../../domain/not-valid.ts";
import { type Probe, probeCodec } from "../../domain/probe.ts";
import { NextBody } from "../../generated/client/review-tool-probe.g.ts";

const decodeNextRequest = (
	raw: z.output<typeof NextBody>,
): Effect.Effect<{ readonly probe: Probe; readonly turn: Forward }, NotValid> =>
	Effect.succeed({
		probe: probeCodec.decode(NextBody.decode(raw).probe),
		turn: Forward.create(),
	});

export { decodeNextRequest };
