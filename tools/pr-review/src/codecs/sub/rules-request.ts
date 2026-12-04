import { Effect } from "effect";
import type { z } from "zod";
import type { NotValid } from "../../domain/not-valid.ts";
import { Probe } from "../../domain/probe.ts";
import { RulesBody } from "../../generated/client/review-tool-probe.g.ts";

const decodeRulesRequest = (
	raw: z.output<typeof RulesBody>,
): Effect.Effect<Probe, NotValid> =>
	Effect.succeed(Probe.of(RulesBody.decode(raw).probe));

export { decodeRulesRequest };
