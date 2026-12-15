import { Effect } from "effect";
import document from "../../../schemas/review-tool.openapi.json" with {
	type: "json",
};
import { encode as encodePrepare } from "../../codecs/main/prepare-response.ts";
import { encode as encodeStatus } from "../../codecs/main/status-response.ts";
import type { MainController } from "../../controller/main/main-controller.ts";
import { type Answer, helpAnswer } from "../common/answer.ts";
import {
	type Arguments,
	prepareCommandOf,
	statusCommandOf,
} from "../common/command-line.ts";
import type { Commands } from "../common/runner.ts";

const mainCommands = (controller: MainController): Commands => ({
	prepare: (commandArguments: Arguments): Effect.Effect<Answer, Answer> =>
		encodePrepare(
			prepareCommandOf(commandArguments).pipe(
				Effect.flatMap(([url, directory, spawn]) =>
					controller.prepare(url, directory, spawn),
				),
			),
		),
	status: (commandArguments: Arguments): Effect.Effect<Answer, Answer> =>
		encodeStatus(
			statusCommandOf(commandArguments).pipe(
				Effect.flatMap((directory) =>
					controller.status(directory).pipe(Effect.orDie),
				),
			),
		),
});

const mainTool = (controller: MainController): Commands => ({
	...mainCommands(controller),
	"-h": (): Effect.Effect<Answer, Answer> =>
		Effect.succeed(helpAnswer(document)),
});

export { mainTool };
