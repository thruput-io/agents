import { HostFailure, type HostFailureCases } from "./host-failure.ts";

class HostError extends HostFailure {
	declare private readonly nominal: never;
	private constructor() {
		super();
		Object.freeze(this);
	}
	static create(): HostError {
		return new HostError();
	}
	override match<Result>(cases: HostFailureCases<Result>): Result {
		return cases.hostError(this);
	}
}

export { HostError };
