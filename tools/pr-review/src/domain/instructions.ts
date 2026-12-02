import type { AcknowledgementRequest } from "./acknowledgement-request.ts";
import type { Context } from "./context.ts";
import type { Usage } from "./usage.ts";
import type { Workflow } from "./workflow.ts";

class Instructions {
	private readonly heldWorkflow: Workflow;
	private readonly heldContext: Context;
	private readonly heldUsage: Usage;
	private readonly heldRequest!: AcknowledgementRequest;

	private constructor(workflow: Workflow, context: Context, usage: Usage) {
		this.heldWorkflow = workflow;
		this.heldContext = context;
		this.heldUsage = usage;
	}

	static of(workflow: Workflow, context: Context, usage: Usage): Instructions {
		const created = new Instructions(workflow, context, usage);
		Object.freeze(created);
		return created;
	}

	asking(request: AcknowledgementRequest): Instructions {
		const copy = new Instructions(
			this.heldWorkflow,
			this.heldContext,
			this.heldUsage,
		);
		Object.defineProperty(copy, "heldRequest", { value: request });
		Object.freeze(copy);
		return copy;
	}

	workflow(): Workflow {
		return this.heldWorkflow;
	}

	context(): Context {
		return this.heldContext;
	}

	usage(): Usage {
		return this.heldUsage;
	}

	request(): AcknowledgementRequest {
		return this.heldRequest;
	}
}

export { Instructions };
