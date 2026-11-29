import type { Acknowledgement as AcknowledgementShape } from "../generated/domain/acknowledgement.g.ts";

class Acknowledgement {
	declare private readonly sentence: AcknowledgementShape["sentence"];

	private constructor(shape: AcknowledgementShape) {
		this.sentence = shape.sentence;
		Object.freeze(this);
	}
}

export { Acknowledgement };
