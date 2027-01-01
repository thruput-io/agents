import type { Effect } from "effect";
import { decode as decodeContext } from "../../codecs/sub/context-request.ts";
import type { NotValid, Session } from "../../domain/index.ts";
import { ContextBody } from "../../generated/client/review-tool-probe.g.ts";
import { type Arguments, namedRequest } from "../common/parsing.ts";
import type { ProbeHandle } from "../common/probe-handle.ts";
import { DefineCommand } from "./define-command.ts";
import { ProbeSession } from "./probe-session.ts";

class BriefingProbeReader {
	private readonly handle: ProbeHandle;

	private constructor(handle: ProbeHandle) {
		this.handle = handle;
		Object.freeze(this);
	}

	static forHandle(handle: ProbeHandle): BriefingProbeReader {
		return new BriefingProbeReader(handle);
	}

	instructions(): Effect.Effect<ProbeSession, NotValid> {
		return ProbeSession.instructionsFrom(this.handle);
	}

	rules(): Effect.Effect<ProbeSession, NotValid> {
		return ProbeSession.rulesFrom(this.handle);
	}

	context(): Effect.Effect<Session, NotValid> {
		return namedRequest(ContextBody, decodeContext, [this.handle.toArg()]);
	}

	define(args: Arguments): Effect.Effect<DefineCommand, NotValid> {
		return DefineCommand.from(this.handle, args);
	}
}

export { BriefingProbeReader };
