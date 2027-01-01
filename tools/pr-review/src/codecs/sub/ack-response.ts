import { Effect } from "effect";
import type { z } from "zod";
import type { NotValid } from "../../domain/errors.ts";
import { Instructions } from "../../domain/instructions.ts";
import type { Ledger } from "../../domain/ledger.ts";
import {
	Ack200Response,
	AckDefaultResponse,
	type Instructions200Response,
	type InstructionsDefaultResponse,
} from "../../generated/client/review-tool-probe.g.ts";
import type { Rule } from "../../generated/domain/domain.g.ts";
import { encode as encodeInstructions } from "./instructions-response.ts";

class AckRefusal {
	private readonly told: Instructions200Response;

	private constructor(told: Instructions200Response) {
		this.told = told;
		Object.freeze(this);
	}

	static encode(
		refused: Instructions | NotValid,
	): Effect.Effect<Ack200Response, AckDefaultResponse> {
		return AckRefusal.instructionsOrFailure(refused).pipe(
			Effect.matchEffect({
				onSuccess: (told: Instructions200Response) =>
					Effect.fail(new AckRefusal(told).present()),
				onFailure: (failure: InstructionsDefaultResponse) =>
					Effect.fail(AckDefaultResponse.encode(failure)),
			}),
		);
	}

	private static instructionsOrFailure(
		refused: Instructions | NotValid,
	): Effect.Effect<Instructions200Response, InstructionsDefaultResponse> {
		if (refused instanceof Instructions) {
			return encodeInstructions(Effect.succeed(refused));
		}
		return encodeInstructions(Effect.fail(refused));
	}

	private present(): AckDefaultResponse {
		return AckDefaultResponse.encode({
			...this.told,
			request: [
				"Acknowledgement rejected: the argument sent to ack did not match the required sentence.",
				"Pass the exact sentence verbatim as a single quoted argument to ack.",
				this.told.request,
			].join(" "),
		});
	}
}

Object.freeze(AckRefusal);

const encodeAckRefusal = (
	refused: Instructions | NotValid,
): Effect.Effect<Ack200Response, AckDefaultResponse> =>
	AckRefusal.encode(refused);

const encode = (
	result: Effect.Effect<readonly [Ledger, number], Instructions | NotValid>,
): Effect.Effect<
	z.infer<typeof Ack200Response>,
	z.infer<typeof AckDefaultResponse>
> =>
	result.pipe(
		Effect.map(([ledger, maxTime]: readonly [Ledger, number]) => {
			const remaining = ledger.unjudged();
			const done = ledger.verdicts().length;
			const total = done + remaining.length;
			return Ack200Response.encode({
				remaining: remaining.map((rule: Rule) => rule.id),
				status: `${done}/${total} verdicts, time left : ${maxTime} seconds`,
			});
		}),
		Effect.catch(encodeAckRefusal),
	);

export { encode };
