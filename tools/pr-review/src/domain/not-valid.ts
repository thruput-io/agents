import { SessionFailure, type SessionFailureCases } from "./session-failure.ts";

class NotValid extends SessionFailure {
	declare private readonly nominal: never;
	private constructor() {
		super();
		Object.freeze(this);
	}
	static create(): NotValid {
		return new NotValid();
	}
	static is(value: object): value is NotValid {
		return value instanceof NotValid;
	}
	override match<Result>(cases: SessionFailureCases<Result>): Result {
		return cases.notValid(this);
	}
}

export { NotValid };
