import { Effect } from "effect";
import document from "../../../schemas/review-tool.openapi.json" with {
	type: "json",
};
import { type Status, StatusAnswerCodec } from "../../codecs/status-answer.ts";
import type { MainController } from "../../controller/main/main-controller.ts";
import type { ReviewStatus } from "../../domain/review-status.ts";
import type { Rules } from "../../domain/rules.ts";
import type { Session } from "../../domain/session.ts";
import { type Answer, failureAnswer, helpAnswer } from "../common/answer.ts";
import {
	type Arguments,
	prepareCommandOf,
	statusCommandOf,
} from "../common/command-line.ts";
import type { Commands } from "../common/runner.ts";

const statusOf =
	(session: Session) =>
	(status: ReviewStatus): Status =>
		StatusAnswerCodec.encode({ session, status });

const mainCommands = (controller: MainController, rules: Rules): Commands => ({
	prepare: (commandArguments: Arguments): Effect.Effect<Answer, Answer> =>
		prepareCommandOf(commandArguments).pipe(
			Effect.flatMap(({ url, workdir }) =>
				controller.prepare(url, workdir, rules),
			),
			Effect.flatMap((session: Session) =>
				controller.status(session).pipe(Effect.map(statusOf(session))),
			),
			Effect.mapError(failureAnswer),
		),
	status: (commandArguments: Arguments): Effect.Effect<Answer, Answer> =>
		statusCommandOf(commandArguments).pipe(
			Effect.flatMap((workdir: Session) =>
				controller.status(workdir).pipe(Effect.map(statusOf(workdir))),
			),
			Effect.mapError(failureAnswer),
		),
});

const mainTool = (controller: MainController, rules: Rules): Commands => ({
	...mainCommands(controller, rules),
	"-h": (): Effect.Effect<Answer, Answer> =>
		Effect.succeed(helpAnswer(document)),
});

export { mainTool };
