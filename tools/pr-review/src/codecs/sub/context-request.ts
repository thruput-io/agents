import { Effect } from "effect";
import type { z } from "zod";
import type { NotValid } from "../../domain/errors.ts";
import type { Session } from "../../domain/session.ts";
import type { ContextBody } from "../../generated/client/review-tool-probe.g.ts";
import { decode as decodeProbe } from "./instructions-request.ts";

const decode = (
	raw: Effect.Effect<z.output<typeof ContextBody>, Error>,
): Effect.Effect<Session, NotValid> =>
	decodeProbe(raw).pipe(Effect.map((pair) => pair[1]));

export { decode };
