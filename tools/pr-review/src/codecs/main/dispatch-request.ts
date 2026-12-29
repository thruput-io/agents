import { Effect } from "effect";
import type { z } from "zod";
import { ContextSelection } from "../../domain/context-selection.ts";
import { NotValid } from "../../domain/errors.ts";
import { Session } from "../../domain/session.ts";
import {
	DispatchBody,
	type SpawnSpec,
} from "../../generated/client/review-tool.g.ts";

const buildDispatch = (
	parsed: z.output<typeof DispatchBody>,
): Effect.Effect<readonly [Session, ContextSelection, SpawnSpec], NotValid> => {
	const decoded = DispatchBody.decode(parsed);
	return Session.from(decoded.session).pipe(
		Effect.map(
			(session: Session): readonly [Session, ContextSelection, SpawnSpec] => [
				session,
				ContextSelection.of({ paths: decoded.contextFiles }),
				decoded.spawn,
			],
		),
	);
};

const decode = (
	raw: Effect.Effect<z.output<typeof DispatchBody>, Error>,
): Effect.Effect<readonly [Session, ContextSelection, SpawnSpec], NotValid> =>
	raw.pipe(
		Effect.mapError((err: Error): NotValid => NotValid.fromCause(err)),
		Effect.flatMap(buildDispatch),
	);

export { decode };
