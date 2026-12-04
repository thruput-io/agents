import { Effect } from "effect";
import { NotValid } from "./not-valid.ts";

const texts = new WeakMap<AcknowledgementRequest, string>();

class AcknowledgementRequest {
	private constructor() {
		Object.freeze(this);
	}

	static create(): AcknowledgementRequest {
		return new AcknowledgementRequest();
	}
}

const acknowledgementRequestCodec = {
	decode: (text: string): AcknowledgementRequest => {
		const request = AcknowledgementRequest.create();
		texts.set(request, text);

		return request;
	},
	encode: (request: AcknowledgementRequest): Effect.Effect<string, NotValid> =>
		Effect.fromNullishOr(texts.get(request)).pipe(
			Effect.mapError((): NotValid => NotValid.create()),
		),
};

export { AcknowledgementRequest, acknowledgementRequestCodec };
