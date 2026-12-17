#!/usr/bin/env node
import process from "node:process";
import { Effect } from "effect";
import { Hosts } from "../../adapters/hosts.ts";
import { AccessToken } from "../../adapters/hosts-auth.ts";
import { MainController } from "../../controller/main/main-controller.ts";
import type { Governance } from "../../domain/index.ts";
import { surfaceStore } from "../../persistence/disk/surface-store.ts";
import { loadGovernance } from "../../persistence/governance.ts";
import { ledgerPersistence } from "../../persistence/ledger.ts";
import { AgentFactory } from "../../runtime/agent-factory.ts";
import { readEnv } from "../common/env.ts";
import { type Printed, run } from "../common/runner.ts";
import { mainTool } from "./main-commands.ts";

const gh: AccessToken = AccessToken.from(
	await Effect.runPromise(readEnv("GH_TOKEN")),
);
const ado: AccessToken = AccessToken.from(
	await Effect.runPromise(readEnv("AZURE_DEVOPS_EXT_PAT")),
);
const ackSeconds: string = await Effect.runPromise(
	readEnv("REVIEW_ACK_TIMEOUT_SECONDS"),
);
const maxSeconds: string = await Effect.runPromise(
	readEnv("REVIEW_MAX_TIME_SECONDS"),
);
const governance: Governance = await loadGovernance();

const printed: Printed = await Effect.runPromise(
	run(
		mainTool(
			MainController.over({
				host: Hosts.create(gh, ado),
				surfaces: surfaceStore,
				ledgers: ledgerPersistence,
				governance,
				reconciler: AgentFactory.reconciler({ ackSeconds, maxSeconds }),
			}),
			AgentFactory.providerFor,
		),
		process.argv.slice(2),
	),
);

process.stdout.write(printed.line, (): never => process.exit(printed.exitCode));
