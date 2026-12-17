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

const UnknownFormat = DomainError.of(
	<Result>(cases: { readonly unknownFormat: () => Result }): Result =>
		cases.unknownFormat(),
);
type UnknownFormat = typeof UnknownFormat;

const TooLarge = DomainError.of(
	<Result>(cases: { readonly tooLarge: () => Result }): Result =>
		cases.tooLarge(),
);
type TooLarge = typeof TooLarge;

const Refused = DomainError.of(
	<Result>(cases: { readonly refused: () => Result }): Result =>
		cases.refused(),
);
type Refused = typeof Refused;

const HostError = DomainError.of(
	<Result>(cases: { readonly hostError: () => Result }): Result =>
		cases.hostError(),
);
type HostError = typeof HostError;

const NotValid = DomainError.of(
	<Result>(cases: { readonly notValid: () => Result }): Result =>
		cases.notValid(),
);
type NotValid = typeof NotValid;

const WorkdirFailed = DomainError.of(
	<Result>(cases: { readonly workdirFailed: () => Result }): Result =>
		cases.workdirFailed(),
);
type WorkdirFailed = typeof WorkdirFailed;

const NotStarted = DomainError.of(
	<Result>(cases: { readonly notStarted: () => Result }): Result =>
		cases.notStarted(),
);
type NotStarted = typeof NotStarted;

const NotAssigned = DomainError.of(
	<Result>(cases: { readonly notAssigned: () => Result }): Result =>
		cases.notAssigned(),
);
type NotAssigned = typeof NotAssigned;

const NotDefined = DomainError.of(
	<Result>(cases: { readonly notDefined: () => Result }): Result =>
		cases.notDefined(),
);
type NotDefined = typeof NotDefined;

const NoPage = DomainError.of(
	<Result>(cases: { readonly noPage: () => Result }): Result => cases.noPage(),
);
type NoPage = typeof NoPage;

type HostErrorResponse = UnknownFormat | TooLarge | Refused | HostError;
type PrepareErrorResponse =
	| HostErrorResponse
	| NotValid
	| WorkdirFailed
	| NotStarted;
type StatusErrorResponse = NotValid;
type LookupErrorResponse = NotValid;
type GatedErrorResponse = NotValid;
type DefineErrorResponse = NotValid | NotDefined;
type PageErrorResponse = NotValid | NoPage;
type ReportErrorResponse = NotValid | NotAssigned;

export type {
	DefineErrorResponse,
	GatedErrorResponse,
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
