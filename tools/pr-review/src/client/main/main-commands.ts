import { Effect } from "effect";
import document from "../../../schemas/review-tool.openapi.json" with {
	type: "json",
};
import type { MainController } from "../../controller/main/main-controller.ts";
import type { Session } from "../../domain/session.ts";
import type { Probes } from "../../domain/task.ts";
import {
	type Answer,
	failureAnswer,
	helpAnswer,
} from "../../perimeters/answer.ts";
import {
	prepareCommandOf,
	statusCommandOf,
} from "../../perimeters/command-line.ts";
import { statusAnswer } from "../../perimeters/status-answer.ts";
import type { Commands } from "../common/runner.ts";

const mainCommands = (
	controller: MainController,
	probesFor: (session: Session) => Probes,
): Commands => ({
	prepare: (
		commandArguments: readonly string[],
	): Effect.Effect<Answer, Answer> =>
		prepareCommandOf(commandArguments).pipe(
			Effect.flatMap(({ url, workdir }) =>
				controller.prepare(url, workdir, probesFor),
			),
			Effect.flatMap((session: Session) =>
				controller.status(session).pipe(Effect.map(statusAnswer(session))),
			),
			Effect.mapError(failureAnswer),
		),
	status: (
		commandArguments: readonly string[],
	): Effect.Effect<Answer, Answer> =>
		statusCommandOf(commandArguments).pipe(
			Effect.flatMap((workdir: Session) =>
				controller.status(workdir).pipe(Effect.map(statusAnswer(workdir))),
			),
			Effect.mapError(failureAnswer),
		),
});

const mainTool = (
	controller: MainController,
	probesFor: (session: Session) => Probes,
): Commands => ({
	...mainCommands(controller, probesFor),
	"-h": (): Effect.Effect<Answer, Answer> =>
		Effect.succeed(helpAnswer(document)),
});

export { mainTool };
