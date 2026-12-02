import type { AcknowledgementRequest } from "./acknowledgement-request.ts";
import type { Context } from "./context.ts";
import type { Usage } from "./usage.ts";
import type { Workflow } from "./workflow.ts";

class Instructions {
	private readonly heldWorkflow: Workflow;
	private readonly heldContext: Context;
	private readonly heldUsage: Usage;
	private readonly heldRequest: AcknowledgementRequest;

	private constructor([workflow, context, usage, request]: readonly [
		Workflow,
		Context,
		Usage,
		AcknowledgementRequest,
	]) {
		this.heldWorkflow = workflow;
		this.heldContext = context;
		this.heldUsage = usage;
		this.heldRequest = request;
		Object.freeze(this);
	}

	static of(
		parts: readonly [Workflow, Context, Usage, AcknowledgementRequest],
	): Instructions {
		return new Instructions(parts);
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
