interface CauseCases<Result> {
	present: (err: Error) => Result;
	absent: () => Result;
}

const rootError = (err: Error): Error => {
	if (err.cause instanceof Error && err.cause.message.length > 0) {
		return err.cause;
	}
	return err;
};

interface HasCause {
	onCause: <Result>(cases: CauseCases<Result>) => Result;
}

class DomainError<Dispatch extends <Result>(cases: never) => Result> {
	private readonly dispatch: Dispatch;
	private readonly causeError: Error | undefined;
	readonly match: Dispatch;

	private constructor(dispatch: Dispatch, causeError: Error | undefined) {
		this.dispatch = dispatch;
		this.causeError = causeError;
		this.match = dispatch;
		Object.freeze(this);
	}

	static of<D extends <Result>(cases: never) => Result>(
		dispatch: D,
	): DomainError<D> {
		return new DomainError(dispatch, undefined);
	}

	fromCause(err: Error): DomainError<Dispatch> {
		return new DomainError(this.dispatch, rootError(err));
	}

	adopt(err: Error | HasCause): DomainError<Dispatch> {
		if (err instanceof Error) {
			return this.fromCause(err);
		}
		return err.onCause({
			present: (cause: Error) => this.fromCause(cause),
			absent: () => this,
		});
	}

	onCause<Result>(cases: CauseCases<Result>): Result {
		if (this.causeError !== undefined && this.causeError.message.length > 0) {
			return cases.present(this.causeError);
		}
		return cases.absent();
	}
}

interface UnknownFormatCases<Result> {
	readonly unknownFormat: () => Result;
}
const UnknownFormat = DomainError.of(
	<Result>(cases: UnknownFormatCases<Result>): Result => cases.unknownFormat(),
);
type UnknownFormat = typeof UnknownFormat;

interface TooLargeCases<Result> {
	readonly tooLarge: () => Result;
}
const TooLarge = DomainError.of(
	<Result>(cases: TooLargeCases<Result>): Result => cases.tooLarge(),
);
type TooLarge = typeof TooLarge;

interface RefusedCases<Result> {
	readonly refused: () => Result;
}
const Refused = DomainError.of(
	<Result>(cases: RefusedCases<Result>): Result => cases.refused(),
);
type Refused = typeof Refused;

interface HostErrorCases<Result> {
	readonly hostError: () => Result;
}
const HostError = DomainError.of(
	<Result>(cases: HostErrorCases<Result>): Result => cases.hostError(),
);
type HostError = typeof HostError;

interface NotValidCases<Result> {
	readonly notValid: () => Result;
}
const NotValid = DomainError.of(
	<Result>(cases: NotValidCases<Result>): Result => cases.notValid(),
);
type NotValid = typeof NotValid;

interface WorkdirFailedCases<Result> {
	readonly workdirFailed: () => Result;
}
const WorkdirFailed = DomainError.of(
	<Result>(cases: WorkdirFailedCases<Result>): Result => cases.workdirFailed(),
);
type WorkdirFailed = typeof WorkdirFailed;

interface NotStartedCases<Result> {
	readonly notStarted: () => Result;
}
const NotStarted = DomainError.of(
	<Result>(cases: NotStartedCases<Result>): Result => cases.notStarted(),
);
type NotStarted = typeof NotStarted;

interface NotAssignedCases<Result> {
	readonly notAssigned: () => Result;
}
const NotAssigned = DomainError.of(
	<Result>(cases: NotAssignedCases<Result>): Result => cases.notAssigned(),
);
type NotAssigned = typeof NotAssigned;

interface NotDefinedCases<Result> {
	readonly notDefined: () => Result;
}
const NotDefined = DomainError.of(
	<Result>(cases: NotDefinedCases<Result>): Result => cases.notDefined(),
);
type NotDefined = typeof NotDefined;

interface NoPageCases<Result> {
	readonly noPage: () => Result;
}
const NoPage = DomainError.of(
	<Result>(cases: NoPageCases<Result>): Result => cases.noPage(),
);
type NoPage = typeof NoPage;

type HostErrorResponse = UnknownFormat | TooLarge | Refused | HostError;
type PrepareErrorResponse =
	| HostErrorResponse
	| NotValid
	| WorkdirFailed
	| NotStarted;
type DispatchErrorResponse = NotValid | NotStarted;
type StatusErrorResponse = NotValid;
type LookupErrorResponse = NotValid;
type DefineErrorResponse = NotValid | NotDefined;
type PageErrorResponse = NotValid | NoPage;
type ReportErrorResponse = NotValid | NotAssigned | HostError;

export type {
	DefineErrorResponse,
	DispatchErrorResponse,
	LookupErrorResponse,
	PageErrorResponse,
	PrepareErrorResponse,
	ReportErrorResponse,
	StatusErrorResponse,
};
export {
	HostError,
	NoPage,
	NotAssigned,
	NotDefined,
	NotStarted,
	NotValid,
	Refused,
	TooLarge,
	UnknownFormat,
	WorkdirFailed,
};
