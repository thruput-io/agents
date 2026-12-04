interface SessionFailureCases<Result> {
	notValid: (failure: SessionFailure) => Result;
	noReview: (failure: SessionFailure) => Result;
	workdirFailed: (failure: SessionFailure) => Result;
	notStarted: (failure: SessionFailure) => Result;
}

abstract class SessionFailure {
	protected constructor() {}

	abstract match<Result>(cases: SessionFailureCases<Result>): Result;
}

export type { SessionFailureCases };
export { SessionFailure };
