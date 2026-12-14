import type {
	AcknowledgementRequestText,
	WorkflowStep,
} from "../generated/domain/domain.g.ts";

class Instructions {
	private readonly steps: readonly WorkflowStep[];
	private readonly prompt: string;
	private readonly commands: readonly string[];
	private readonly acknowledgement: AcknowledgementRequestText;

	private constructor([workflow, context, usage, request]: readonly [
		readonly WorkflowStep[],
		string,
		readonly string[],
		AcknowledgementRequestText,
	]) {
		this.steps = Object.freeze([...workflow]);
		this.prompt = context;
		this.commands = Object.freeze([...usage]);
		this.acknowledgement = request;
		Object.freeze(this);
	}

	static of(
		parts: readonly [
			readonly WorkflowStep[],
			string,
			readonly string[],
			AcknowledgementRequestText,
		],
	): Instructions {
		return new Instructions(parts);
	}

	workflow(): readonly WorkflowStep[] {
		return this.steps;
	}

	context(): string {
		return this.prompt;
	}

	usage(): readonly string[] {
		return this.commands;
	}

	request(): AcknowledgementRequestText {
		return this.acknowledgement;
	}
}

export { Instructions };
