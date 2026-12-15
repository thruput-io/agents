import { ProbeTier } from "../generated/domain/domain.g.ts";

interface ModelCases<Result> {
	readonly fast: () => Result;
	readonly reasoning: () => Result;
}

class DomainModel {
	private readonly value: ProbeTier;

	private constructor(value: ProbeTier) {
		this.value = value;
		Object.freeze(this);
	}

	static of(value: ProbeTier): DomainModel {
		return new DomainModel(value);
	}

	static from(tier: ProbeTier): DomainModel {
		if (tier === ProbeTier.enum.reasoning) {
			return ReasoningModel;
		}
		return FastModel;
	}

	choose<Result>(cases: ModelCases<Result>): Result {
		if (this.value === ProbeTier.enum.reasoning) {
			return cases.reasoning();
		}
		return cases.fast();
	}
}

const FastModel: DomainModel = DomainModel.of(ProbeTier.enum.fast);
const ReasoningModel: DomainModel = DomainModel.of(ProbeTier.enum.reasoning);

export { DomainModel };
