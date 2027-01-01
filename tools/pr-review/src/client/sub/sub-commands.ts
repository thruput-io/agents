import { Effect } from "effect";
import document from "../../../schemas/review-tool-probe.openapi.json" with {
	type: "json",
};
import { encode as encodeAck } from "../../codecs/sub/ack-response.ts";
import { encode as encodeContext } from "../../codecs/sub/context-response.ts";
import { encode as encodeDefine } from "../../codecs/sub/define-response.ts";
import { encode as encodeInstructions } from "../../codecs/sub/instructions-response.ts";
import { encode as encodePage } from "../../codecs/sub/page-response.ts";
import { encode as encodeReport } from "../../codecs/sub/report-response.ts";
import { encode as encodeRules } from "../../codecs/sub/rules-response.ts";
import type { BriefingController } from "../../controller/sub/briefing-controller.ts";
import type { ContextController } from "../../controller/sub/context-controller.ts";
import type { PagingController } from "../../controller/sub/paging-controller.ts";
import type { ProgressController } from "../../controller/sub/progress-controller.ts";
import type {
	Forward,
	Instructions,
	NoPage,
	NotValid,
	PageStanding,
	Probe,
	ReportRequest,
	Session,
} from "../../domain/index.ts";
import { type Answer, helpAnswer } from "../common/answer.ts";
import { type Arguments, encodedAnswer } from "../common/parsing.ts";
import type { ProbeHandle } from "../common/probe-handle.ts";
import type { Commands } from "../common/runner.ts";
import type { AckCommand, AckTarget } from "./ack-command.ts";
import type { DefineCommand } from "./define-command.ts";
import type { PageCommand } from "./page-command.ts";
import type {
	BriefingTarget,
	PageSink,
	ProbeSession,
} from "./probe-session.ts";
import type { ReportCommand, ReportTarget } from "./report-command.ts";
import { BriefingProbeReader } from "./sub-command-line.ts";
import { ProgressProbeReader } from "./sub-progress-command-line.ts";

type Answered = Effect.Effect<Answer, Answer>;

type BriefingActions = Pick<
	BriefingController,
	"instructions" | "rules" | "define"
>;
type ContextActions = Pick<ContextController, "context">;
type PagingActions = Pick<PagingController, "page">;
type ProgressActions = Pick<ProgressController, "ack" | "report">;

interface SubControllers {
	readonly briefing: BriefingActions;
	readonly context: ContextActions;
	readonly paging: PagingActions;
	readonly progress: ProgressActions;
}

const probeUsage: readonly string[] = Object.values(document.paths)
	.filter(
		(entry) =>
			entry.put.operationId !== document.paths["/instructions"].put.operationId,
	)
	.map((entry) => entry.put.description);

class SubCommandSet {
	private readonly briefing: BriefingProbeReader;
	private readonly progress: ProgressProbeReader;
	private readonly controllers: SubControllers;

	private constructor(handle: ProbeHandle, controllers: SubControllers) {
		this.briefing = BriefingProbeReader.forHandle(handle);
		this.progress = ProgressProbeReader.forHandle(handle);
		this.controllers = controllers;
		Object.freeze(this);
	}

	static over(handle: ProbeHandle, controllers: SubControllers): SubCommandSet {
		return new SubCommandSet(handle, controllers);
	}

	commands(): Commands {
		return {
			instructions: (): Answered => this.instructions(),
			rules: (): Answered => this.rules(),
			define: (args: Arguments): Answered =>
				encodedAnswer(
					encodeDefine,
					Effect.flatMap(this.briefing.define(args), (cmd: DefineCommand) =>
						cmd.defineOn(this.controllers.briefing),
					),
				),
			context: (): Answered =>
				encodedAnswer(
					encodeContext,
					Effect.flatMap(this.briefing.context(), (s: Session) =>
						this.controllers.context.context(s),
					),
				),
			page: (args: Arguments): Answered =>
				encodedAnswer(
					encodePage,
					Effect.flatMap(this.progress.page(args), (cmd: PageCommand) =>
						cmd.pageOn(this.pageSink([])),
					),
				),
			ack: (args: Arguments): Answered => this.ack(args),
			report: (args: Arguments): Answered => this.report(args),
			"-h": (): Answered => Effect.succeed(helpAnswer(document)),
		};
	}

	private instructions(): Answered {
		return encodedAnswer(
			encodeInstructions,
			Effect.flatMap(this.briefing.instructions(), (ps: ProbeSession) =>
				ps.instructionsOn(this.briefingTarget()),
			),
		);
	}

	private briefingTarget(): BriefingTarget {
		return {
			instructions: (
				p: Probe,
				s: Session,
			): Effect.Effect<Instructions, NotValid> =>
				this.controllers.briefing.instructions([p, s]),
			rules: (p: Probe, s: Session): Answered =>
				encodedAnswer(encodeRules, this.controllers.briefing.rules([p, s])),
		};
	}

	private ackTarget(): AckTarget {
		return {
			acceptAck: (p: Probe, s: Session): Answered =>
				encodedAnswer(encodeAck, this.controllers.progress.ack([p, s])),
			refuseAck: (p: Probe, s: Session): Answered =>
				encodedAnswer(
					encodeAck,
					this.controllers.briefing
						.instructions([p, s])
						.pipe(Effect.flatMap((told) => Effect.fail(told))),
				),
		};
	}

	private reportTarget(): ReportTarget {
		const { progress } = this.controllers;
		return {
			acceptReport: (p: Probe, s: Session, req: ReportRequest): Answered =>
				encodedAnswer(encodeReport, progress.report([p, s], req)),
		};
	}

	private pageSink(steps: readonly Forward[]): PageSink {
		const frozen = Object.freeze([...steps]);
		return {
			step: (step: Forward): PageSink => this.pageSink([...frozen, step]),
			pageFor: (s: Session): Effect.Effect<PageStanding, NotValid | NoPage> =>
				this.controllers.paging.page(s, frozen),
		};
	}

	private rules(): Answered {
		return this.briefing.rules().pipe(
			Effect.matchEffect({
				onSuccess: (ps: ProbeSession) => ps.rulesOn(this.briefingTarget()),
				onFailure: (e: NotValid) => encodedAnswer(encodeRules, Effect.fail(e)),
			}),
		);
	}

	private ack(args: Arguments): Answered {
		return this.progress.ack(args).pipe(
			Effect.matchEffect({
				onSuccess: (cmd: AckCommand) => cmd.executeOn(this.ackTarget()),
				onFailure: (e: NotValid) => encodedAnswer(encodeAck, Effect.fail(e)),
			}),
		);
	}

	private report(args: Arguments): Answered {
		return this.progress.report(args).pipe(
			Effect.matchEffect({
				onSuccess: (cmd: ReportCommand) => cmd.reportOn(this.reportTarget()),
				onFailure: (e: NotValid) => encodedAnswer(encodeReport, Effect.fail(e)),
			}),
		);
	}
}

const subTool = (handle: ProbeHandle, controllers: SubControllers): Commands =>
	SubCommandSet.over(handle, controllers).commands();

export { probeUsage, subTool };
