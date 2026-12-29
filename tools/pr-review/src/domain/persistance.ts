import type { Effect } from "effect";
import type { Group, Rule } from "../generated/domain/domain.g.ts";
import type { ContextSelection } from "./context-selection.ts";
import type { HostError, NotValid } from "./errors.ts";
import type { FullContext } from "./full-context.ts";
import type { Ledger } from "./ledger.ts";
import type { PackagedChange } from "./packaged-change.ts";
import type { Review } from "./review.ts";
import type { ReviewThreads } from "./review-threads.ts";
import type { Session } from "./session.ts";
import type { Surface } from "./surface.ts";

interface Persistence<
	Read,
	Write = Read,
	Written = Write,
	ReadErr = NotValid,
	WriteErr = NotValid,
> {
	readonly read: (session: Session) => Effect.Effect<Read, ReadErr>;
	readonly write: (
		session: Session,
		value: Write,
	) => Effect.Effect<Written, WriteErr>;
}

interface ContextReader {
	readonly read: (session: Session) => Effect.Effect<FullContext, NotValid>;
}

interface LedgerPersistence {
	readonly readProbe: (
		session: Session,
		group: Group,
	) => Effect.Effect<Ledger, NotValid>;
	readonly writeProbe: (
		session: Session,
		ledger: Ledger,
	) => Effect.Effect<Ledger, NotValid>;
	readonly readAll: (
		session: Session,
	) => Effect.Effect<readonly Rule[], NotValid>;
	readonly readReview: (session: Session) => Effect.Effect<Review, NotValid>;
}

type ChangePersistence = Persistence<
	Surface,
	PackagedChange,
	Session,
	NotValid,
	HostError
>;

type ContextPersistence = Persistence<
	FullContext,
	ContextSelection,
	FullContext,
	NotValid,
	NotValid
>;

type ThreadPersistence = Persistence<ReviewThreads>;

export type {
	ChangePersistence,
	ContextPersistence,
	ContextReader,
	LedgerPersistence,
	ThreadPersistence,
};
