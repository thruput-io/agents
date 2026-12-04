interface SessionFailureCases<Result> {
	notValid(): Result;
	noReview(): Result;
	workdirFailed(): Result;
	notStarted(): Result;
}

abstract class SessionFailure {
	protected constructor() {}

	abstract match<Result>(cases: SessionFailureCases<Result>): Result;
}

export type { SessionFailureCases };
export { SessionFailure };
