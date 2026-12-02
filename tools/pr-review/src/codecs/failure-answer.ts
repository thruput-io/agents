import { Match } from "effect";
import type { z } from "zod";
import { AlreadyReviewed } from "../domain/already-reviewed.ts";
import { HostError } from "../domain/host-error.ts";
import { NoPage } from "../domain/no-page.ts";
import { NoReview } from "../domain/no-review.ts";
import { NotAcknowledged } from "../domain/not-acknowledged.ts";
import { NotAssigned } from "../domain/not-assigned.ts";
import { NotDefined } from "../domain/not-defined.ts";
import { NotStarted } from "../domain/not-started.ts";
import { NotValid } from "../domain/not-valid.ts";
import { Refused } from "../domain/refused.ts";
import { TooLarge } from "../domain/too-large.ts";
import { UnknownFormat } from "../domain/unknown-format.ts";
import { WorkdirFailed } from "../domain/workdir-failed.ts";
import { PrepareDefaultResponse } from "../generated/client/review-tool.g.ts";

type Refusal = z.infer<typeof PrepareDefaultResponse>;

type Failure =
	| NotValid
	| UnknownFormat
	| AlreadyReviewed
	| TooLarge
	| Refused
	| HostError
	| NotStarted
	| NoReview
	| NotDefined
	| NotAssigned
	| NoPage
	| NotAcknowledged
	| WorkdirFailed;

interface Kind<Value> {
	readonly prototype: Value;
	[Symbol.hasInstance]: (value: object) => boolean;
}

const a =
	<Value extends object>(kind: Kind<Value>) =>
	(value: object): value is Value =>
		value instanceof kind;

const refusalOf: (failure: Failure) => Refusal = Match.type<Failure>().pipe(
	Match.when(a(NotValid), (): Refusal => ({ failure: "not-valid" })),
	Match.when(a(UnknownFormat), (): Refusal => ({ failure: "unknown-format" })),
	Match.when(
		a(AlreadyReviewed),
		(): Refusal => ({ failure: "already-reviewed" }),
	),
	Match.when(a(TooLarge), (): Refusal => ({ failure: "too-large" })),
	Match.when(a(Refused), (): Refusal => ({ failure: "refused" })),
	Match.when(a(HostError), (): Refusal => ({ failure: "host-error" })),
	Match.when(a(NotStarted), (): Refusal => ({ failure: "not-started" })),
	Match.when(a(NoReview), (): Refusal => ({ failure: "no-review" })),
	Match.when(a(NotDefined), (): Refusal => ({ failure: "not-defined" })),
	Match.when(a(NotAssigned), (): Refusal => ({ failure: "not-assigned" })),
	Match.when(a(NoPage), (): Refusal => ({ failure: "no-page" })),
	Match.when(
		a(NotAcknowledged),
		(): Refusal => ({ failure: "not-acknowledged" }),
	),
	Match.when(a(WorkdirFailed), (): Refusal => ({ failure: "workdir-failed" })),
	Match.exhaustive,
);

const encodeFailureAnswer = (failure: Failure): Refusal =>
	PrepareDefaultResponse.encode(refusalOf(failure));

const hostError = (): HostError => HostError.create();
const unknownFormat = (): UnknownFormat => UnknownFormat.create();
const noReview = (): NoReview => NoReview.create();
const notValid = (): NotValid => NotValid.create();

export type { Failure, Refusal };
export { encodeFailureAnswer, hostError, noReview, notValid, unknownFormat };
