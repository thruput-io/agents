import { HostFailure, type HostFailureCases } from "./host-failure.ts";

class AlreadyReviewed extends HostFailure {
	declare private readonly nominal: never;
	private constructor() {
		super();
		Object.freeze(this);
	}
	static create(): AlreadyReviewed {
		return new AlreadyReviewed();
	}
	override match<Result>(cases: HostFailureCases<Result>): Result {
		return cases.alreadyReviewed(this);
	}
}

export { AlreadyReviewed };
