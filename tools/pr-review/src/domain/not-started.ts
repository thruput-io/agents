import { SessionFailure, type SessionFailureCases } from "./session-failure.ts";

class NotStarted extends SessionFailure {
	declare private readonly nominal: never;
	private constructor() {
		super();
		Object.freeze(this);
	}
	static create(): NotStarted {
		return new NotStarted();
	}
	override match<Result>(cases: SessionFailureCases<Result>): Result {
		return cases.notStarted(this);
	}
}

export { NotStarted };
