#!/usr/bin/env node
import process from "node:process";
import { Effect } from "effect";
import {
	notYetImplementedAgent,
	notYetImplementedHost,
} from "../../adapters/not-yet-implemented/not-yet-implemented.ts";
import { reviewStoreOver } from "../../controller/common/reviews.ts";
import { diskStoreOver } from "../../persistence/disk/disk-store.ts";
import { reviewFileAt } from "../../persistence/disk/review-file.ts";
import { rules } from "../common/rules.ts";
import { type Printed, run } from "../common/runner.ts";
import { subTool } from "./sub-commands.ts";

const printed: Printed = await Effect.runPromise(
	run(
		subTool(
			notYetImplementedHost,
			reviewStoreOver(diskStoreOver(reviewFileAt), rules),
			notYetImplementedAgent,
		),
		process.argv.slice(2),
	),
);

process.stdout.write(printed.line, (): never => process.exit(printed.exitCode));
