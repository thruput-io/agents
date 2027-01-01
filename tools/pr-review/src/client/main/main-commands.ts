import { Effect } from "effect";
import document from "../../../schemas/review-tool.openapi.json" with {
	type: "json",
};
import { encode as encodeDispatch } from "../../codecs/main/dispatch-response.ts";
import { encode as encodePrepare } from "../../codecs/main/prepare-response.ts";
import { encode as encodeStatus } from "../../codecs/main/status-response.ts";
import type { MainController } from "../../controller/main/main-controller.ts";
import type { Session } from "../../domain/index.ts";
import { type Answer, helpAnswer } from "../common/answer.ts";
import { type Arguments, encodedAnswer } from "../common/parsing.ts";
import type { Commands } from "../common/runner.ts";
import {
	type AgentsLocator,
	type DispatchCommand,
	dispatchCommandOf,
	prepareCommandOf,
	statusCommandOf,
} from "./main-command-line.ts";

type MainActions = Pick<MainController, "prepare" | "dispatch" | "status">;

class MainCommandSet {
	private readonly controller: MainActions;
	private readonly agents: AgentsLocator;

	private constructor(controller: MainActions, agents: AgentsLocator) {
		this.controller = controller;
		this.agents = agents;
		Object.freeze(this);
	}

	static over(controller: MainActions, agents: AgentsLocator): MainCommandSet {
		return new MainCommandSet(controller, agents);
	}

	commands(): Commands {
		return {
			prepare: (args: Arguments): Effect.Effect<Answer, Answer> =>
				this.prepare(args),
			dispatch: (args: Arguments): Effect.Effect<Answer, Answer> =>
				this.dispatch(args),
			status: (args: Arguments): Effect.Effect<Answer, Answer> =>
				this.status(args),
			"-h": (): Effect.Effect<Answer, Answer> =>
				Effect.succeed(helpAnswer(document)),
		};
	}

	private prepare(commandArguments: Arguments): Effect.Effect<Answer, Answer> {
		return encodedAnswer(
			encodePrepare,
			prepareCommandOf(commandArguments).pipe(
				Effect.flatMap((session: Session) => this.controller.prepare(session)),
			),
		);
	}

	private dispatch(commandArguments: Arguments): Effect.Effect<Answer, Answer> {
		return encodedAnswer(
			encodeDispatch,
			dispatchCommandOf(commandArguments).pipe(
				Effect.flatMap((command: DispatchCommand) =>
					command.dispatchOn(this.controller, this.agents),
				),
			),
		);
	}

	private status(commandArguments: Arguments): Effect.Effect<Answer, Answer> {
		return encodedAnswer(
			encodeStatus,
			statusCommandOf(commandArguments).pipe(
				Effect.flatMap((directory: Session) =>
					this.controller.status(directory),
				),
			),
		);
	}
}

const mainTool = (controller: MainActions, agents: AgentsLocator): Commands =>
	MainCommandSet.over(controller, agents).commands();

export type { SpawnSpec } from "../../generated/client/review-tool.g.ts";
export type { AgentsLocator } from "./main-command-line.ts";
export { mainTool };
