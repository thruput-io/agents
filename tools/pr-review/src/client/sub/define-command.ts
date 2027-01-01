import { Effect } from "effect";
import { decode as decodeDefine } from "../../codecs/sub/define-request.ts";
import type {
	GovernanceEntry,
	NotDefined,
	NotValid,
	Term,
} from "../../domain/index.ts";
import { DefineBody } from "../../generated/client/review-tool-probe.g.ts";
import { type Arguments, namedRequest } from "../common/parsing.ts";
import type { ProbeHandle } from "../common/probe-handle.ts";
import { type DefineTarget, ProbeSession } from "./probe-session.ts";

class DefineCommand {
	private readonly target: ProbeSession;
	private readonly targetTerm: Term;

	private constructor(target: ProbeSession, targetTerm: Term) {
		this.target = target;
		this.targetTerm = targetTerm;
		Object.freeze(this);
	}

	static from(
		handle: ProbeHandle,
		args: Arguments,
	): Effect.Effect<DefineCommand, NotValid> {
		return namedRequest(DefineBody, decodeDefine, [
			handle.toArg(),
			...args,
		]).pipe(
			Effect.map((decoded) => {
				const [pair, item] = decoded;
				const [probe, session] = pair;
				return new DefineCommand(ProbeSession.of(probe, session), item);
			}),
		);
	}

	defineOn(target: DefineTarget): Effect.Effect<GovernanceEntry, NotDefined> {
		return this.target.defineTermOn(target, this.targetTerm);
	}
}

export { DefineCommand };
