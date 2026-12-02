import type { Context as ContextShape } from "../generated/domain/context.g.ts";

class Context {
	private readonly task: ContextShape["task"];

	private constructor(shape: ContextShape) {
		this.task = shape.task;
		Object.freeze(this);
	}

	static of(shape: ContextShape): Context {
		return new Context(shape);
	}

	static shapeOf(context: Context): ContextShape {
		return { task: context.task };
	}
}

export { Context };
