import type { AcknowledgementRequest as AcknowledgementRequestShape } from "../generated/domain/acknowledgement-request.g.ts";

class AcknowledgementRequest {
	private readonly text: AcknowledgementRequestShape["text"];

	private constructor(shape: AcknowledgementRequestShape) {
		this.text = shape.text;
		Object.freeze(this);
	}

	static of(shape: AcknowledgementRequestShape): AcknowledgementRequest {
		return new AcknowledgementRequest(shape);
	}

	static shapeOf(request: AcknowledgementRequest): AcknowledgementRequestShape {
		return { text: request.text };
	}
}

export { AcknowledgementRequest };
