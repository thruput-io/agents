#!/usr/bin/env node
import { resolve } from "node:path";
import process from "node:process";
import { Effect } from "effect";
import { Hosts } from "../../adapters/hosts.ts";
import { AccessToken } from "../../adapters/hosts-auth.ts";
import { BriefingController } from "../../controller/sub/briefing-controller.ts";
import { ContextController } from "../../controller/sub/context-controller.ts";
import { PagingController } from "../../controller/sub/paging-controller.ts";
import { ProgressController } from "../../controller/sub/progress-controller.ts";
import type { Governance } from "../../domain/index.ts";
import { contextStore } from "../../persistence/context-store.ts";
import { loadGovernance } from "../../persistence/governance.ts";
import { ledgerPersistence } from "../../persistence/persistance.ts";
import { surfaceStore } from "../../persistence/surface-store.ts";
import { AgentFactory } from "../../runtime/agent-factory.ts";
import { readEnv } from "../common/env.ts";
import { ProbeHandle } from "../common/probe-handle.ts";
import { type Printed, run } from "../common/runner.ts";
import { probeUsage, subTool } from "./sub-commands.ts";

const host: Hosts = Hosts.create(
	AccessToken.from(await Effect.runPromise(readEnv("GH_TOKEN"))),
	AccessToken.from(await Effect.runPromise(readEnv("AZURE_DEVOPS_EXT_PAT"))),
);
const probeHandle: ProbeHandle = ProbeHandle.from(
	await Effect.runPromise(readEnv("REVIEW_PROBE")),
);
const rootDir = resolve(import.meta.dirname, "../..");
const governance: Governance = await Effect.runPromise(loadGovernance(rootDir));

const printed: Printed = await Effect.runPromise(
	run(
		subTool(probeHandle, {
			briefing: BriefingController.over({
				governance,
				usage: probeUsage,
			}),
			context: ContextController.over(contextStore),
			paging: PagingController.over(surfaceStore),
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
