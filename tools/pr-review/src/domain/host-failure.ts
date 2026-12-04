interface HostFailureCases<Result> {
	unknownFormat(): Result;
	alreadyReviewed(): Result;
	tooLarge(): Result;
	refused(): Result;
	hostError(): Result;
}

abstract class HostFailure {
	protected constructor() {}

	abstract match<Result>(cases: HostFailureCases<Result>): Result;
}

export type { HostFailureCases };
export { HostFailure };
