#!/usr/bin/env node
import process from "node:process";
import { Effect } from "effect";
import { Hosts } from "../../adapters/hosts.ts";
import { MainController } from "../../controller/main/main-controller.ts";
import { diskChangeUnpacker } from "../../persistence/disk/change-unpacker.ts";
import { diskWorkdir } from "../../persistence/disk-workdir.ts";
import { diskPersistence } from "../../persistence/persistance.ts";
import { AgentFactory } from "../../runtime/agent-factory.ts";
import { type Printed, run } from "../common/runner.ts";
import { mainTool } from "./main-commands.ts";

const printed: Printed = await Effect.runPromise(
	run(
		mainTool(
			MainController.over({
				host: Hosts.create(),
				unpacker: diskChangeUnpacker,
				workdirOf: diskWorkdir,
				persistence: diskPersistence,
				agentsOf: AgentFactory.create,
			}),
		),
		process.argv.slice(2),
	),
);

process.stdout.write(printed.line, (): never => process.exit(printed.exitCode));
