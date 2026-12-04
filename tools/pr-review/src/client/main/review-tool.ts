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
import type { Rules } from "../../domain/index.ts";
import { diskChangeUnpacker } from "../../persistence/disk/change-unpacker.ts";
import { diskStoreOver } from "../../persistence/disk/disk-store.ts";
import { reviewFileAt } from "../../persistence/disk/review-file.ts";
import { loadRules } from "../common/load-rules.ts";
import { type Printed, run } from "../common/runner.ts";
import { mainTool } from "./main-commands.ts";

const gitHost = GitHost.create(notYetImplementedHost);

const printed: Printed = await Effect.runPromise(
	loadRules().pipe(
		Effect.matchEffect({
			onSuccess: (rules: Rules): Effect.Effect<Printed> =>
				run(
					mainTool(
						MainController.over({
							host: gitHost,
							unpacker: diskChangeUnpacker,
							store: reviewStoreOver(diskStoreOver(reviewFileAt), rules),
							agent: notYetImplementedAgent,
						}),
						rules,
					),
					process.argv.slice(2),
				),
			onFailure: (): Effect.Effect<Printed> => run({}, []),
		}),
	),
);

process.stdout.write(printed.line, (): never => process.exit(printed.exitCode));
