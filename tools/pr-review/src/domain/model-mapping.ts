import type { DomainModel } from "./domain-model.ts";

class ModelMapping {
	private readonly fastModel: string;
	private readonly reasoningModel: string;

	private constructor(fastModel: string, reasoningModel: string) {
		this.fastModel = fastModel;
		this.reasoningModel = reasoningModel;
		Object.freeze(this);
	}

	static of(fastModel: string, reasoningModel: string): ModelMapping {
		return new ModelMapping(fastModel, reasoningModel);
	}

	modelFor(model: DomainModel): string {
		return model.choose({
			fast: (): string => this.fastModel,
			reasoning: (): string => this.reasoningModel,
		});
	}
}

export { ModelMapping };
