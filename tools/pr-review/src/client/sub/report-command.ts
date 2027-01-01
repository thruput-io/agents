import { Effect } from "effect";
import { decode as decodeInstructions } from "../../codecs/sub/instructions-request.ts";
import { decode as decodeReport } from "../../codecs/sub/report-request.ts";
import type {
	NotValid,
	Probe,
	ReportRequest,
	Session,
} from "../../domain/index.ts";
import {
	InstructionsBody,
	ReportBody,
} from "../../generated/client/review-tool-probe.g.ts";
import type { Answer } from "../common/answer.ts";
import {
	type Arguments,
	jsonRequest,
	namedRequest,
} from "../common/parsing.ts";
import type { ProbeHandle } from "../common/probe-handle.ts";

interface ReportTarget {
	readonly acceptReport: (
		probe: Probe,
		session: Session,
		request: ReportRequest,
	) => Effect.Effect<Answer, Answer>;
}

class ReportCommand {
	private readonly targetProbe: Probe;
	private readonly targetSession: Session;
	private readonly request: ReportRequest;

	private constructor(
		targetProbe: Probe,
		targetSession: Session,
		request: ReportRequest,
	) {
		this.targetProbe = targetProbe;
		this.targetSession = targetSession;
		this.request = request;
		Object.freeze(this);
	}

	static from(
		handle: ProbeHandle,
		args: Arguments,
	): Effect.Effect<ReportCommand, NotValid> {
		return Effect.all([
			namedRequest(InstructionsBody, decodeInstructions, [handle.toArg()]),
			jsonRequest(ReportBody, decodeReport, args),
		]).pipe(
			Effect.map((decoded) => {
				const [pair, request] = decoded;
				const [targetProbe, targetSession] = pair;
				return new ReportCommand(targetProbe, targetSession, request);
			}),
		);
	}

	reportOn(target: ReportTarget): Effect.Effect<Answer, Answer> {
		return target.acceptReport(
			this.targetProbe,
			this.targetSession,
			this.request,
		);
	}
}

export type { ReportTarget };
export { ReportCommand };
