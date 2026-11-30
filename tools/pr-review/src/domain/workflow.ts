import type { Workflow as WorkflowShape } from "../generated/domain/workflow.g.ts";

class Workflow {
	declare private readonly steps: WorkflowShape["steps"];

	private constructor(shape: WorkflowShape) {
		this.steps = shape.steps;
		Object.freeze(this);
	}
}

export { Workflow };
