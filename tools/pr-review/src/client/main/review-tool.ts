#!/usr/bin/env node
import process from "node:process";
import { Effect } from "effect";
import { GitHost } from "../../adapters/git/git-host.ts";
import {
	notYetImplementedAgent,
	notYetImplementedHost,
} from "../../adapters/not-yet-implemented/not-yet-implemented.ts";
import { reviewStoreOver } from "../../controller/common/reviews.ts";
import { MainController } from "../../controller/main/main-controller.ts";
import type { TargetUrl } from "../../domain/target-url.ts";
import { diskStoreOver } from "../../persistence/disk/disk-store.ts";
import { reviewFileAt } from "../../persistence/disk/review-file.ts";
import { rules } from "../common/rules.ts";
import { type Printed, run } from "../common/runner.ts";
import { mainTool } from "./main-commands.ts";

const gitHost = GitHost.create();

const printed: Printed = await Effect.runPromise(
	run(
		mainTool(
			MainController.over(
				{
					...notYetImplementedHost,
					canHandle: (url: TargetUrl) => gitHost.canHandle(url),
				},
				reviewStoreOver(diskStoreOver(reviewFileAt), rules),
				notYetImplementedAgent,
			),
			rules,
		),
		process.argv.slice(2),
	),
);

process.stdout.write(printed.line, (): never => process.exit(printed.exitCode));
