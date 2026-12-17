#!/usr/bin/env node
import process from "node:process";
import { Effect } from "effect";
import { Hosts } from "../../adapters/hosts.ts";
import { AccessToken } from "../../adapters/hosts-auth.ts";
import { BriefingController } from "../../controller/sub/briefing-controller.ts";
import { PagingController } from "../../controller/sub/paging-controller.ts";
import { ProgressController } from "../../controller/sub/progress-controller.ts";
import type { Governance } from "../../domain/index.ts";
import { surfaceStore } from "../../persistence/disk/surface-store.ts";
import { loadGovernance } from "../../persistence/governance.ts";
import { ledgerPersistence } from "../../persistence/ledger.ts";
import { AgentFactory } from "../../runtime/agent-factory.ts";
import { readEnv } from "../common/env.ts";
import { type Printed, run } from "../common/runner.ts";
import { probeUsage, subTool } from "./sub-commands.ts";

const host: Hosts = Hosts.create(
	AccessToken.from(await Effect.runPromise(readEnv("GH_TOKEN"))),
	AccessToken.from(await Effect.runPromise(readEnv("AZURE_DEVOPS_EXT_PAT"))),
);
const probeHandle: string = await Effect.runPromise(readEnv("REVIEW_PROBE"));
const governance: Governance = await loadGovernance();

const printed: Printed = await Effect.runPromise(
	run(
		subTool(probeHandle, {
			briefing: BriefingController.over({
				ledgers: ledgerPersistence,
				governance,
				usage: probeUsage,
			}),
			paging: PagingController.over(ledgerPersistence, surfaceStore),
			progress: ProgressController.over({
				ledgers: ledgerPersistence,
				surfaces: surfaceStore,
				governance,
				host,
				subAgentOf: AgentFactory.subAgent,
			}),
		}),
		process.argv.slice(2),
	),
);

process.stdout.write(printed.line, (): never => process.exit(printed.exitCode));
