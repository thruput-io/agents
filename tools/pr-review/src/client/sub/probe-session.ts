import { Effect } from "effect";
import { decode as decodeInstructions } from "../../codecs/sub/instructions-request.ts";
import { decode as decodeRules } from "../../codecs/sub/rules-request.ts";
import type {
	Forward,
	GovernanceEntry,
	Instructions,
	NoPage,
	NotDefined,
	NotValid,
	PageStanding,
	Probe,
	Session,
	Term,
} from "../../domain/index.ts";
import {
	InstructionsBody,
	RulesBody,
} from "../../generated/client/review-tool-probe.g.ts";
import type { Answer } from "../common/answer.ts";
import { namedRequest } from "../common/parsing.ts";
import type { ProbeHandle } from "../common/probe-handle.ts";

interface BriefingTarget {
	readonly instructions: (
		probe: Probe,
		session: Session,
	) => Effect.Effect<Instructions, NotValid>;
	readonly rules: (
		probe: Probe,
		session: Session,
	) => Effect.Effect<Answer, Answer>;
}

interface DefineTarget {
	readonly define: (
		term: Term,
		probe: Probe,
		session: Session,
	) => Effect.Effect<GovernanceEntry, NotDefined>;
}

interface PageSink {
	readonly step: (forward: Forward) => PageSink;
	readonly pageFor: (
		session: Session,
	) => Effect.Effect<PageStanding, NotValid | NoPage>;
}

class ProbeSession {
	private readonly targetProbe: Probe;
	private readonly targetSession: Session;

	private constructor(targetProbe: Probe, targetSession: Session) {
		this.targetProbe = targetProbe;
		this.targetSession = targetSession;
		Object.freeze(this);
	}

	static of(probe: Probe, session: Session): ProbeSession {
		return new ProbeSession(probe, session);
	}

	static instructionsFrom(
		handle: ProbeHandle,
	): Effect.Effect<ProbeSession, NotValid> {
		return namedRequest(InstructionsBody, decodeInstructions, [
			handle.toArg(),
		]).pipe(Effect.map(ProbeSession.wrapPair));
	}

	static rulesFrom(handle: ProbeHandle): Effect.Effect<ProbeSession, NotValid> {
		return namedRequest(RulesBody, decodeRules, [handle.toArg()]).pipe(
			Effect.map(ProbeSession.wrapPair),
		);
	}

	private static wrapPair(pair: readonly [Probe, Session]): ProbeSession {
		const [targetProbe, targetSession] = pair;
		return new ProbeSession(targetProbe, targetSession);
	}

	instructionsOn(
		target: BriefingTarget,
	): Effect.Effect<Instructions, NotValid> {
		return target.instructions(this.targetProbe, this.targetSession);
	}

	rulesOn(target: BriefingTarget): Effect.Effect<Answer, Answer> {
		return target.rules(this.targetProbe, this.targetSession);
	}

	pageWith(sink: PageSink): Effect.Effect<PageStanding, NotValid | NoPage> {
		return sink.pageFor(this.targetSession);
	}

	defineTermOn(
		target: DefineTarget,
		term: Term,
	): Effect.Effect<GovernanceEntry, NotDefined> {
		return target.define(term, this.targetProbe, this.targetSession);
	}
}

export type { BriefingTarget, DefineTarget, PageSink };
export { ProbeSession };
