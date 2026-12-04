import { HostFailure, type HostFailureCases } from "./host-failure.ts";

class Refused extends HostFailure {
	declare private readonly nominal: never;
	private constructor() {
		super();
		Object.freeze(this);
	}
	static create(): Refused {
		return new Refused();
	}
	override match<Result>(cases: HostFailureCases<Result>): Result {
		return cases.refused(this);
	}
}

export { Refused };
