import type { Workflow as WorkflowShape } from "../generated/domain/workflow.g.ts";

class Workflow {
	private readonly steps: WorkflowShape["steps"];

	private constructor(shape: WorkflowShape) {
		this.steps = shape.steps;
		Object.freeze(this);
	}

	static of(shape: WorkflowShape): Workflow {
		return new Workflow(shape);
	}

	static shapeOf(workflow: Workflow): WorkflowShape {
		return { steps: workflow.steps };
	}
}

export { Workflow };
