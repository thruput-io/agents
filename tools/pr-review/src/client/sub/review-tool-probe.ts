#!/usr/bin/env node
import process from "node:process";
import { Config, Effect, Schema } from "effect";
import { AzureToken } from "../../adapters/azure/azure-token.ts";
import { GitHubToken } from "../../adapters/github/github-token.ts";
import { Hosts } from "../../adapters/hosts.ts";
import { BriefingController } from "../../controller/sub/briefing-controller.ts";
import { PagingController } from "../../controller/sub/paging-controller.ts";
import { ProgressController } from "../../controller/sub/progress-controller.ts";
import { pagesIn } from "../../persistence/disk/diff-pages.ts";
import { diskWorkdir } from "../../persistence/disk-workdir.ts";
import { diskPersistence } from "../../persistence/persistance.ts";
import { AgentFactory } from "../../runtime/agent-factory.ts";
import { type Printed, run } from "../common/runner.ts";
import { probeUsage, subTool } from "./sub-commands.ts";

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
		subTool(
			BriefingController.over(diskWorkdir, diskPersistence, probeUsage),
			PagingController.over(diskWorkdir, pagesIn),
			ProgressController.over({
				workdirOf: diskWorkdir,
				pagesOf: pagesIn,
				persistence: diskPersistence,
				subAgentOf: AgentFactory.subAgent,
				host: Hosts.create(githubToken, azureToken),
			}),
		),
		process.argv.slice(2),
	),
);

process.stdout.write(printed.line, (): never => process.exit(printed.exitCode));
