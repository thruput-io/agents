import { Ajv2020 } from "ajv/dist/2020.js";
import { Effect } from "effect";
import type { z } from "zod";
import probesFileSchema from "../../../schemas/probes-file.schema.json" with {
	type: "json",
};
import { Acknowledgement } from "../../domain/acknowledgement.ts";
import { NotValid } from "../../domain/not-valid.ts";
import { type Probe, probeCodec } from "../../domain/probe.ts";
import type { AcknowledgementSentence } from "../../generated/client/probes-file.g.ts";
import { AckBody } from "../../generated/client/review-tool-probe.g.ts";

const ajv = new Ajv2020({ strict: false });
const checkSentence = ajv.compile<AcknowledgementSentence>(
	probesFileSchema.$defs.AcknowledgementSentence,
);

const sentenceOf = (
	acknowledgement: z.output<typeof AckBody.shape.acknowledgement>,
): Effect.Effect<Acknowledgement, NotValid> => {
	if (checkSentence(acknowledgement)) {
		return Effect.succeed(Acknowledgement.create());
	}

	return Effect.fail(NotValid.create());
};

const decodeAckRequest = (
	raw: z.output<typeof AckBody>,
): Effect.Effect<
	{
		readonly probe: Probe;
		readonly sent: Effect.Effect<Acknowledgement, NotValid>;
	},
	NotValid
> => {
	const { probe, acknowledgement } = AckBody.decode(raw);

	return Effect.succeed({
		probe: probeCodec.decode(probe),
		sent: sentenceOf(acknowledgement),
	});
};

export { decodeAckRequest };
