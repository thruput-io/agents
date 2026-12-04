#!/usr/bin/env node
import process from "node:process";
import { Effect } from "effect";
import { Hosts } from "../../adapters/hosts.ts";
import { notYetImplementedAgent } from "../../adapters/not-yet-implemented/not-yet-implemented.ts";
import { reviewStoreOver } from "../../controller/common/reviews.ts";
import { BriefingController } from "../../controller/sub/briefing-controller.ts";
import { PagingController } from "../../controller/sub/paging-controller.ts";
import { ProgressController } from "../../controller/sub/progress-controller.ts";
import type { Rules } from "../../domain/index.ts";
import { diskStoreOver } from "../../persistence/disk/disk-store.ts";
import { reviewFileAt } from "../../persistence/disk/review-file.ts";
import { loadRules } from "../common/load-rules.ts";
import { type Printed, run } from "../common/runner.ts";
import { subTool } from "./sub-commands.ts";

const printed: Printed = await Effect.runPromise(
	loadRules().pipe(
		Effect.matchEffect({
			onSuccess: (rules: Rules): Effect.Effect<Printed> => {
				const store = reviewStoreOver(diskStoreOver(reviewFileAt), rules);

				return run(
					subTool(
						BriefingController.over(store, rules.glossary()),
						PagingController.over(store),
						ProgressController.over(
							Hosts.create(),
							store,
							notYetImplementedAgent,
						),
					),
					process.argv.slice(2),
				);
			},
			onFailure: (): Effect.Effect<Printed> => run({}, []),
		}),
	),
);

process.stdout.write(printed.line, (): never => process.exit(printed.exitCode));
