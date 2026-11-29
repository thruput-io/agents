import type { Definition as DefinitionShape } from "../generated/domain/definition.g.ts";

class Definition {
	declare private readonly text: DefinitionShape["text"];

	private constructor(shape: DefinitionShape) {
		this.text = shape.text;
		Object.freeze(this);
	}
}

export { Definition };
