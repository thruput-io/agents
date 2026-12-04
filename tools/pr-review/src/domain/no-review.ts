import { SessionFailure, type SessionFailureCases } from "./session-failure.ts";

class NoReview extends SessionFailure {
	declare private readonly nominal: never;
	private constructor() {
		super();
		Object.freeze(this);
	}
	static create(): NoReview {
		return new NoReview();
	}
	static is(value: object): value is NoReview {
		return value instanceof NoReview;
	}
	override match<Result>(cases: SessionFailureCases<Result>): Result {
		return cases.noReview(this);
	}
}

export { NoReview };
