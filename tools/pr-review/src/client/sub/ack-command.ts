import { Effect } from "effect";
import { decode as decodeAck } from "../../codecs/sub/ack-request.ts";
import type {
	AcknowledgementSentence,
	NotValid,
	Probe,
	Session,
} from "../../domain/index.ts";
import { AckBody } from "../../generated/client/review-tool-probe.g.ts";
import type { Answer } from "../common/answer.ts";
import { type Arguments, namedRequest } from "../common/parsing.ts";
import type { ProbeHandle } from "../common/probe-handle.ts";

interface AckTarget {
	readonly acceptAck: (
		probe: Probe,
		session: Session,
	) => Effect.Effect<Answer, Answer>;
	readonly refuseAck: (
		probe: Probe,
		session: Session,
	) => Effect.Effect<Answer, Answer>;
}

class AckCommand {
	private readonly targetProbe: Probe;
	private readonly targetSession: Session;
	private readonly ackEffect: Effect.Effect<AcknowledgementSentence, NotValid>;

	private constructor(
		targetProbe: Probe,
		targetSession: Session,
		ackEffect: Effect.Effect<AcknowledgementSentence, NotValid>,
	) {
		this.targetProbe = targetProbe;
		this.targetSession = targetSession;
		this.ackEffect = ackEffect;
		Object.freeze(this);
	}

	static from(
		handle: ProbeHandle,
		args: Arguments,
	): Effect.Effect<AckCommand, NotValid> {
		return namedRequest(AckBody, decodeAck, [handle.toArg(), ...args]).pipe(
			Effect.map((decoded) => {
				const [pair, ackEffect] = decoded;
				const [targetProbe, targetSession] = pair;
				return new AckCommand(targetProbe, targetSession, ackEffect);
			}),
		);
	}

	executeOn(target: AckTarget): Effect.Effect<Answer, Answer> {
		return this.ackEffect.pipe(
			Effect.matchEffect({
				onSuccess: () => target.acceptAck(this.targetProbe, this.targetSession),
				onFailure: () => target.refuseAck(this.targetProbe, this.targetSession),
			}),
		);
	}
}

export type { AckTarget };
export { AckCommand };
