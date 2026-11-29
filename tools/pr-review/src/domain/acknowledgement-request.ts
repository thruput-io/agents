import type { AcknowledgementRequest as AcknowledgementRequestShape } from "../generated/domain/acknowledgement-request.g.ts";

class AcknowledgementRequest {
	declare private readonly text: AcknowledgementRequestShape["text"];

	private constructor(shape: AcknowledgementRequestShape) {
		this.text = shape.text;
		Object.freeze(this);
	}
}

export { AcknowledgementRequest };
