import type { Context as ContextShape } from "../generated/domain/context.g.ts";

class Context {
	declare private readonly task: ContextShape["task"];

	private constructor(shape: ContextShape) {
		this.task = shape.task;
		Object.freeze(this);
	}
}

export { Context };
