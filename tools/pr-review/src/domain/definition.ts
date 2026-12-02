import type { Definition as DefinitionShape } from "../generated/domain/definition.g.ts";

class Definition {
	private readonly text: DefinitionShape["text"];

	private constructor(shape: DefinitionShape) {
		this.text = shape.text;
		Object.freeze(this);
	}

	static of(shape: DefinitionShape): Definition {
		return new Definition(shape);
	}

	static shapeOf(definition: Definition): DefinitionShape {
		return { text: definition.text };
	}
}

export { Definition };
