const ErrorKind = {
	unknownFormat: "unknownFormat",
	tooLarge: "tooLarge",
	refused: "refused",
	hostError: "hostError",
	notValid: "notValid",
	workdirFailed: "workdirFailed",
	notStarted: "notStarted",
	notAcknowledged: "notAcknowledged",
	notAssigned: "notAssigned",
	notDefined: "notDefined",
	noPage: "noPage",
} as const;

type ErrorKind = (typeof ErrorKind)[keyof typeof ErrorKind];

type ErrorCases<Result, Kind extends ErrorKind = ErrorKind> = {
	readonly [K in Kind]: () => Result;
};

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

class DomainError<Kind extends ErrorKind = ErrorKind> {
	private readonly errorKind: Kind;
	private readonly causeError: Error | undefined;

	private constructor(kind: Kind, causeError: Error | undefined) {
		this.errorKind = kind;
		this.causeError = causeError;
		Object.freeze(this);
	}

	static of<Selected extends ErrorKind>(kind: Selected): DomainError<Selected> {
		return new DomainError(kind, undefined);
	}

	fromCause(err: Error): DomainError<Kind> {
		return new DomainError(this.errorKind, rootError(err));
	}

	adopt(err: Error | DomainError<ErrorKind>): DomainError<Kind> {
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

	match<Result>(cases: ErrorCases<Result, Kind>): Result {
		return cases[this.errorKind]();
	}
}

const UnknownFormat: DomainError<typeof ErrorKind.unknownFormat> =
	DomainError.of(ErrorKind.unknownFormat);
type UnknownFormat = typeof UnknownFormat;

const TooLarge: DomainError<typeof ErrorKind.tooLarge> = DomainError.of(
	ErrorKind.tooLarge,
);
type TooLarge = typeof TooLarge;

const Refused: DomainError<typeof ErrorKind.refused> = DomainError.of(
	ErrorKind.refused,
);
type Refused = typeof Refused;

const HostError: DomainError<typeof ErrorKind.hostError> = DomainError.of(
	ErrorKind.hostError,
);
type HostError = typeof HostError;

const NotValid: DomainError<typeof ErrorKind.notValid> = DomainError.of(
	ErrorKind.notValid,
);
type NotValid = typeof NotValid;

const WorkdirFailed: DomainError<typeof ErrorKind.workdirFailed> =
	DomainError.of(ErrorKind.workdirFailed);
type WorkdirFailed = typeof WorkdirFailed;

const NotStarted: DomainError<typeof ErrorKind.notStarted> = DomainError.of(
	ErrorKind.notStarted,
);
type NotStarted = typeof NotStarted;

const NotAcknowledged: DomainError<typeof ErrorKind.notAcknowledged> =
	DomainError.of(ErrorKind.notAcknowledged);
type NotAcknowledged = typeof NotAcknowledged;

const NotAssigned: DomainError<typeof ErrorKind.notAssigned> = DomainError.of(
	ErrorKind.notAssigned,
);
type NotAssigned = typeof NotAssigned;

const NotDefined: DomainError<typeof ErrorKind.notDefined> = DomainError.of(
	ErrorKind.notDefined,
);
type NotDefined = typeof NotDefined;

const NoPage: DomainError<typeof ErrorKind.noPage> = DomainError.of(
	ErrorKind.noPage,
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
type GatedErrorResponse = NotValid | NotAcknowledged;
type DefineErrorResponse = NotValid | NotDefined;
type PageErrorResponse = NotValid | NotAcknowledged | NoPage;
type ReportErrorResponse = NotValid | NotAcknowledged | NotAssigned;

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
	NotAcknowledged,
	NotAssigned,
	NotDefined,
	NotStarted,
	NotValid,
	Refused,
	TooLarge,
	UnknownFormat,
	WorkdirFailed,
};
