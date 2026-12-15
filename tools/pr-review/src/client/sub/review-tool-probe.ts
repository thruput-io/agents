#!/usr/bin/env node
import process from "node:process";
import { Effect } from "effect";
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
				host: Hosts.create(),
			}),
		),
		process.argv.slice(2),
	),
);

process.stdout.write(printed.line, (): never => process.exit(printed.exitCode));
