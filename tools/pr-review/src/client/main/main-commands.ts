import { Effect } from "effect";
import document from "../../../schemas/review-tool.openapi.json" with {
	type: "json",
};
import { encode as encodeDispatch } from "../../codecs/main/dispatch-response.ts";
import { encode as encodePrepare } from "../../codecs/main/prepare-response.ts";
import { encode as encodeStatus } from "../../codecs/main/status-response.ts";
import type { MainController } from "../../controller/main/main-controller.ts";
import type { AgentsProvider } from "../../domain/index.ts";
import type { SpawnSpec } from "../../generated/client/review-tool.g.ts";
import { type Answer, helpAnswer } from "../common/answer.ts";
import {
	type Arguments,
	dispatchCommandOf,
	prepareCommandOf,
	statusCommandOf,
} from "../common/command-line.ts";
import { encodedAnswer } from "../common/parsing.ts";
import type { Commands } from "../common/runner.ts";

type MainActions = Pick<MainController, "prepare" | "dispatch" | "status">;

const mainCommands = (
	controller: MainActions,
	agentsFor: (spawn: SpawnSpec) => AgentsProvider,
): Commands => ({
	prepare: (commandArguments: Arguments): Effect.Effect<Answer, Answer> =>
		encodedAnswer(
			encodePrepare,
			prepareCommandOf(commandArguments).pipe(
				Effect.flatMap(([session, spawn]) =>
					controller.prepare(session, agentsFor(spawn)),
				),
			),
		),
	dispatch: (commandArguments: Arguments): Effect.Effect<Answer, Answer> =>
		encodedAnswer(
			encodeDispatch,
			dispatchCommandOf(commandArguments).pipe(
				Effect.flatMap((triple) =>
					controller.dispatch(triple[0], triple[1], agentsFor(triple[2])),
				),
			),
		),
	status: (commandArguments: Arguments): Effect.Effect<Answer, Answer> =>
		encodedAnswer(
			encodeStatus,
			statusCommandOf(commandArguments).pipe(
				Effect.flatMap((directory) => controller.status(directory)),
			),
		),
});

const mainTool = (
	controller: MainActions,
	agentsFor: (spawn: SpawnSpec) => AgentsProvider,
): Commands => ({
	...mainCommands(controller, agentsFor),
	"-h": (): Effect.Effect<Answer, Answer> =>
		Effect.succeed(helpAnswer(document)),
});

export { mainTool };
