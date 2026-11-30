#!/usr/bin/env node
import process from "node:process";
import { fileURLToPath } from "node:url";
import { Effect } from "effect";
import document from "../../../schemas/review-tool-probe.openapi.json" with {
	type: "json",
};
import {
	notYetImplementedAgent,
	notYetImplementedHost,
} from "../../adapters/not-yet-implemented/not-yet-implemented.ts";
import { reviewStoreOver } from "../../controller/common/reviews.ts";
import type { Rulebook } from "../../generated/perimeters/rulebook.g.ts";
import { usageIn } from "../../perimeters/answer.ts";
import { taskSourceOver } from "../../perimeters/rulebook.ts";
import { diskStoreOver } from "../../persistence/disk/disk-store.ts";
import { reviewFileAt } from "../../persistence/disk/review-file.ts";
import { rulebookIn } from "../../persistence/disk/rule-files.ts";
import { type Printed, run } from "../common/runner.ts";
import { subTool } from "./sub-commands.ts";

const rulebook: Rulebook = await rulebookIn(
	fileURLToPath(new URL("../..", import.meta.url)),
	usageIn(document),
);

const printed: Printed = await Effect.runPromise(
	run(
		subTool(
			notYetImplementedHost,
			reviewStoreOver(
				diskStoreOver(reviewFileAt),
				taskSourceOver(Effect.succeed(rulebook)),
			),
			notYetImplementedAgent,
		),
		process.argv.slice(2),
	),
);

process.stdout.write(printed.line, (): never => process.exit(printed.exitCode));
