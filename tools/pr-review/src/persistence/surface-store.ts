import type { Effect } from "effect";
import type { HostError, NotValid } from "../domain/errors.ts";
import type { PackagedChange } from "../domain/packaged-change.ts";
import type { ChangePersistence } from "../domain/persistance.ts";
import type { Session } from "../domain/session.ts";
import type { Surface } from "../domain/surface.ts";
import { SessionCheckout } from "./session-checkout.ts";

const surfaceStore: ChangePersistence = {
	read: (session: Session): Effect.Effect<Surface, NotValid> =>
		SessionCheckout.forSession(session).read(),
	write: (
		session: Session,
		change: PackagedChange,
	): Effect.Effect<Session, HostError> =>
		SessionCheckout.forSession(session).write(change),
};

export { surfaceStore };
