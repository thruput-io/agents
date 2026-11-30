#!/usr/bin/env node
import process from "node:process";
import { fileURLToPath } from "node:url";
import { Effect } from "effect";
import probeDocument from "../../../schemas/review-tool-probe.openapi.json" with {
	type: "json",
};
import { gitBinary } from "../../adapters/git/git-binary.ts";
import { gitHostOver } from "../../adapters/git/git-host.ts";
import {
	notYetImplementedAgent,
	notYetImplementedHost,
} from "../../adapters/not-yet-implemented/not-yet-implemented.ts";
import { reviewStoreOver } from "../../controller/common/reviews.ts";
import { MainController } from "../../controller/main/main-controller.ts";
import type { Rulebook } from "../../generated/perimeters/rulebook.g.ts";
import { usageIn } from "../../perimeters/answer.ts";
import { probesIn, taskSourceOver } from "../../perimeters/rulebook.ts";
import { diskStoreOver } from "../../persistence/disk/disk-store.ts";
import { reviewFileAt } from "../../persistence/disk/review-file.ts";
import { rulebookIn } from "../../persistence/disk/rule-files.ts";
import { type Printed, run } from "../common/runner.ts";
import { mainTool } from "./main-commands.ts";

const rulebook: Rulebook = await rulebookIn(
	fileURLToPath(new URL("../..", import.meta.url)),
	usageIn(probeDocument),
);

const printed: Printed = await Effect.runPromise(
	run(
		mainTool(
			MainController.over(
				{ ...notYetImplementedHost, ...gitHostOver(gitBinary) },
				reviewStoreOver(
					diskStoreOver(reviewFileAt),
					taskSourceOver(Effect.succeed(rulebook)),
				),
				notYetImplementedAgent,
			),
			probesIn(rulebook),
		),
		process.argv.slice(2),
	),
);

process.stdout.write(printed.line, (): never => process.exit(printed.exitCode));
