import { isAbsolute } from "node:path";
import { Effect } from "effect";
import type { z } from "zod";
import { createdDirCodec } from "../../domain/created-dir.ts";
import { NotValid } from "../../domain/not-valid.ts";
import { Session } from "../../domain/session.ts";
import { StatusBody } from "../../generated/client/review-tool.g.ts";

const decodeStatusRequest = (
	raw: z.output<typeof StatusBody>,
): Effect.Effect<Session, NotValid> => {
	const { session } = StatusBody.decode(raw);

	if (!isAbsolute(session)) {
		return Effect.fail(NotValid.create());
	}

	return Effect.succeed(Session.in(createdDirCodec.decode(session)));
};

export { decodeStatusRequest };
