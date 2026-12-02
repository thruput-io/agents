import type { Usage as UsageShape } from "../generated/domain/usage.g.ts";

class Usage {
	private readonly commands: UsageShape["commands"];

	private constructor(shape: UsageShape) {
		this.commands = shape.commands;
		Object.freeze(this);
	}

	static of(shape: UsageShape): Usage {
		return new Usage(shape);
	}

	static shapeOf(usage: Usage): UsageShape {
		return { commands: usage.commands };
	}
}

export { Usage };
