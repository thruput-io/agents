import { HostFailure, type HostFailureCases } from "./host-failure.ts";

class UnknownFormat extends HostFailure {
	declare private readonly nominal: never;
	private constructor() {
		super();
		Object.freeze(this);
	}
	static create(): UnknownFormat {
		return new UnknownFormat();
	}
	override match<Result>(cases: HostFailureCases<Result>): Result {
		return cases.unknownFormat(this);
	}
}

export { UnknownFormat };
