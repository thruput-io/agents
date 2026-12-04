import { SessionFailure, type SessionFailureCases } from "./session-failure.ts";

class WorkdirFailed extends SessionFailure {
	declare private readonly nominal: never;
	private constructor() {
		super();
		Object.freeze(this);
	}
	static create(): WorkdirFailed {
		return new WorkdirFailed();
	}
	override match<Result>(cases: SessionFailureCases<Result>): Result {
		return cases.workdirFailed();
	}
}

export { WorkdirFailed };
