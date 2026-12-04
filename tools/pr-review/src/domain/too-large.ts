import { HostFailure, type HostFailureCases } from "./host-failure.ts";

class TooLarge extends HostFailure {
	declare private readonly nominal: never;
	private constructor() {
		super();
		Object.freeze(this);
	}
	static create(): TooLarge {
		return new TooLarge();
	}
	override match<Result>(cases: HostFailureCases<Result>): Result {
		return cases.tooLarge(this);
	}
}

export { TooLarge };
