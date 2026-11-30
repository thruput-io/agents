import type { Usage as UsageShape } from "../generated/domain/usage.g.ts";

class Usage {
	declare private readonly commands: UsageShape["commands"];

	private constructor(shape: UsageShape) {
		this.commands = shape.commands;
		Object.freeze(this);
	}
}

export { Usage };
