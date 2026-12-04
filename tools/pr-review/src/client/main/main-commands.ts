import { Effect } from "effect";
import document from "../../../schemas/review-tool.openapi.json" with {
	type: "json",
};
import { encodePrepareResponse } from "../../codecs/main/prepare-response.ts";
import { encodeStatusResponse } from "../../codecs/main/status-response.ts";
import type { MainController } from "../../controller/main/main-controller.ts";
import type { ReviewStatus, Rules, Session } from "../../domain/index.ts";
import { type Answer, helpAnswer } from "../common/answer.ts";
import {
	type Arguments,
	prepareCommandOf,
	statusCommandOf,
} from "../common/command-line.ts";
import type { Commands } from "../common/runner.ts";

const mainCommands = (controller: MainController, rules: Rules): Commands => ({
	prepare: (commandArguments: Arguments): Effect.Effect<Answer, Answer> =>
		encodePrepareResponse(
			prepareCommandOf(commandArguments).pipe(
				Effect.flatMap(({ url, workdir }) =>
					controller.prepare(url, workdir, rules),
				),
				Effect.flatMap((session: Session) =>
					controller
						.status(session)
						.pipe(Effect.map((status: ReviewStatus) => ({ session, status }))),
				),
			),
		),
	status: (commandArguments: Arguments): Effect.Effect<Answer, Answer> =>
		encodeStatusResponse(
			statusCommandOf(commandArguments).pipe(
				Effect.flatMap((session: Session) =>
					controller
						.status(session)
						.pipe(Effect.map((status: ReviewStatus) => ({ session, status }))),
				),
			),
		),
});

const mainTool = (controller: MainController, rules: Rules): Commands => ({
	...mainCommands(controller, rules),
	"-h": (): Effect.Effect<Answer, Answer> =>
		Effect.succeed(helpAnswer(document)),
});

export { mainTool };
