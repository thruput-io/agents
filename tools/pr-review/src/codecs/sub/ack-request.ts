import { Effect } from "effect";
import type { z } from "zod";
import type { DirectoryPath } from "../../domain/directory-path.ts";
import { NotValid } from "../../domain/errors.ts";
import { AckBody } from "../../generated/client/review-tool-probe.g.ts";
import {
	AcknowledgementSentence,
	type ProbeId,
} from "../../generated/domain/domain.g.ts";
import { decode as decodeProbe } from "./instructions-request.ts";

const sentenceOf = (
	acknowledgement: z.output<typeof AckBody.shape.acknowledgement>,
): Effect.Effect<AcknowledgementSentence, NotValid> => {
	if (AcknowledgementSentence.validate(acknowledgement)) {
		return Effect.succeed(acknowledgement);
	}

	return Effect.fail(NotValid);
};

const decode = (
	raw: Effect.Effect<z.output<typeof AckBody>, Error>,
): Effect.Effect<
	readonly [
		readonly [ProbeId, DirectoryPath],
		Effect.Effect<AcknowledgementSentence, NotValid>,
	],
	NotValid
> =>
	raw.pipe(
		Effect.mapError((): NotValid => NotValid),
		Effect.flatMap((parsed: z.output<typeof AckBody>) => {
			const { probe, acknowledgement } = AckBody.decode(parsed);

			return decodeProbe(Effect.succeed({ probe })).pipe(
				Effect.map(
					(
						decoded: readonly [ProbeId, DirectoryPath],
					): readonly [
						readonly [ProbeId, DirectoryPath],
						Effect.Effect<AcknowledgementSentence, NotValid>,
					] => [decoded, sentenceOf(acknowledgement)],
				),
			);
		}),
	);

export { decode };
