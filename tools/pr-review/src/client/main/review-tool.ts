#!/usr/bin/env node
import process from "node:process";
import { Config, Effect, Schema } from "effect";
import { AzureToken } from "../../adapters/azure/azure-token.ts";
import { GitHubToken } from "../../adapters/github/github-token.ts";
import { Hosts } from "../../adapters/hosts.ts";
import { MainController } from "../../controller/main/main-controller.ts";
import { diskChangeUnpacker } from "../../persistence/disk/change-unpacker.ts";
import { diskWorkdir } from "../../persistence/disk-workdir.ts";
import { diskPersistence } from "../../persistence/persistance.ts";
import { AgentFactory } from "../../runtime/agent-factory.ts";
import { type Printed, run } from "../common/runner.ts";
import { mainTool } from "./main-commands.ts";

const readEnv = (key: string): Effect.Effect<string> =>
	Effect.gen(function* loadEnv() {
		return yield* Config.schema(Schema.String, key).pipe(
			Config.withDefault(""),
		);
	}).pipe(Effect.orElseSucceed(() => ""));

const [githubToken, azureToken]: readonly [GitHubToken, AzureToken] =
	await Effect.runPromise(
		Effect.all([
			readEnv("GH_TOKEN").pipe(Effect.map(GitHubToken.from)),
			readEnv("AZURE_DEVOPS_EXT_PAT").pipe(Effect.map(AzureToken.from)),
		]),
	);

const printed: Printed = await Effect.runPromise(
	run(
		mainTool(
			MainController.over({
				host: Hosts.create(githubToken, azureToken),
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
