#!/usr/bin/env node
import { join, resolve } from "node:path";
import process from "node:process";
import { Effect } from "effect";
import { Hosts } from "../../adapters/hosts.ts";
import { AccessToken } from "../../adapters/hosts-auth.ts";
import { MainController } from "../../controller/main/main-controller.ts";
import type { AgentsProvider, Governance } from "../../domain/index.ts";
import { loadGovernance } from "../../persistence/governance.ts";
import { sessionStores } from "../../persistence/session-stores.ts";
import { AgentFactory } from "../../runtime/agent-factory.ts";
import { readEnv } from "../common/env.ts";
import { type Printed, run } from "../common/runner.ts";
import {
	type AgentsLocator,
	mainTool,
	type SpawnSpec,
} from "./main-commands.ts";

class MainCli {
	private constructor() {
		Object.freeze(this);
	}

	private static async buildController(): Promise<MainController> {
		const gh = AccessToken.from(await Effect.runPromise(readEnv("GH_TOKEN")));
		const ado = AccessToken.from(
			await Effect.runPromise(readEnv("AZURE_DEVOPS_EXT_PAT")),
		);
		const ackSeconds = await Effect.runPromise(
			readEnv("REVIEW_ACK_TIMEOUT_SECONDS"),
		);
		const maxSeconds = await Effect.runPromise(
			readEnv("REVIEW_MAX_TIME_SECONDS"),
		);
		const rootDir = resolve(import.meta.dirname, "../..");
		const governance: Governance = await Effect.runPromise(
			loadGovernance(rootDir),
		);
		return MainController.over({
			host: Hosts.create(gh, ado),
			...sessionStores,
			governance,
			reconciler: AgentFactory.reconciler({ ackSeconds, maxSeconds }),
		});
	}

	static async start(): Promise<Printed> {
		const probeBin = join(import.meta.dirname, "review-tool-probe.mjs");
		const agents: AgentsLocator = {
			providerFor: (spec: SpawnSpec): AgentsProvider =>
				AgentFactory.providerFor(spec, probeBin),
		};
		const controller = await MainCli.buildController();
		const printed = await Effect.runPromise(
			run(mainTool(controller, agents), process.argv.slice(2)),
		);
		process.stdout.write(printed.line, (): never =>
			process.exit(printed.exitCode),
		);
		return printed;
	}
}

MainCli.start();
