interface HostFailureCases<Result> {
	unknownFormat: (failure: HostFailure) => Result;
	alreadyReviewed: (failure: HostFailure) => Result;
	tooLarge: (failure: HostFailure) => Result;
	refused: (failure: HostFailure) => Result;
	hostError: (failure: HostFailure) => Result;
}

abstract class HostFailure {
	protected constructor() {}

	abstract match<Result>(cases: HostFailureCases<Result>): Result;
}

export type { HostFailureCases };
export { HostFailure };
