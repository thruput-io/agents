import type {
	AcknowledgementRequestText,
	ProbeId,
	ProbeSurface,
	WorkflowStep,
} from "../generated/domain/domain.g.ts";

type ProbeBinding = readonly [ProbeId, string, ProbeSurface];

type InstructionParts = readonly [
	readonly WorkflowStep[],
	string,
	readonly string[],
	AcknowledgementRequestText,
];

class Instructions {
	private readonly steps: readonly WorkflowStep[];
	private readonly prompt: string;
	private readonly commands: readonly string[];
	private readonly acknowledgement: AcknowledgementRequestText;
	private readonly target: ProbeBinding | undefined;

	private constructor(
		[workflow, context, usage, request]: InstructionParts,
		target: ProbeBinding | undefined,
	) {
		this.steps = Object.freeze([...workflow]);
		this.prompt = context;
		this.commands = Object.freeze([...usage]);
		this.acknowledgement = request;
		this.target = target;
		Object.freeze(this);
	}

	static of(parts: InstructionParts): Instructions {
		return new Instructions(parts, undefined);
	}

	static bound(parts: InstructionParts, target: ProbeBinding): Instructions {
		return new Instructions(parts, target);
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

	onTarget<T>(onBound: (target: ProbeBinding) => T, onUnbound: () => T): T {
		if (this.target === undefined) {
			return onUnbound();
		}

		return onBound(this.target);
	}
}

export { Instructions };
