import type { Acknowledgement as AcknowledgementShape } from "../generated/domain/acknowledgement.g.ts";

class Acknowledgement {
	private readonly sentence: AcknowledgementShape["sentence"];

	private constructor(shape: AcknowledgementShape) {
		this.sentence = shape.sentence;
		Object.freeze(this);
	}

	static of(shape: AcknowledgementShape): Acknowledgement {
		return new Acknowledgement(shape);
	}

	static shapeOf(acknowledgement: Acknowledgement): AcknowledgementShape {
		return { sentence: acknowledgement.sentence };
	}
}

export { Acknowledgement };
