#!/usr/bin/env node
import { Buffer } from "node:buffer";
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
import {
	type CommandSpan,
	Telemetry,
	type TracedRun,
} from "../../runtime/telemetry.ts";
import { TracedHost } from "../../runtime/traced-host.ts";
import { readEnv } from "../common/env.ts";
import { type Printed, run } from "../common/runner.ts";
import {
	type AgentsLocator,
	mainTool,
	type SpawnSpec,
} from "./main-commands.ts";

class MainCli implements TracedRun {
	private readonly outcomes: Printed[];

	private constructor(spec: Readonly<{ readonly outcomes: Printed[] }>) {
		this.outcomes = spec.outcomes;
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
			host: TracedHost.over(Hosts.create(gh, ado)),
			...sessionStores,
			governance,
			reconciler: AgentFactory.reconciler({ ackSeconds, maxSeconds }),
		});
	}

	private static async runMainCommand(): Promise<Printed> {
		const probeBin = join(import.meta.dirname, "review-tool-probe.mjs");
		const agents: AgentsLocator = {
			providerFor: (spec: SpawnSpec): AgentsProvider =>
				AgentFactory.providerFor(spec, probeBin),
		};
		const controller = await MainCli.buildController();
		return Effect.runPromise(
			run(mainTool(controller, agents), process.argv.slice(2)),
		);
	}

	async run(span: CommandSpan): Promise<CommandSpan> {
		const printed = await MainCli.runMainCommand();
		const output = Buffer.from(printed.line, "utf8");
		if (printed.exitCode === 0) {
			span.completeOk(output);
		} else {
			span.completeFailure(output);
		}
		await new Promise<void>((done) => {
			process.stdout.write(printed.line, () => done());
		});
		this.outcomes.push(printed);
		return span;
	}

	static async start(): Promise<Telemetry> {
		const telemetry = await Effect.runPromise(Telemetry.forMain());
		const outcomes: Printed[] = [];
		await telemetry.trace(new MainCli({ outcomes }));
		await telemetry.shutdown();
		const [printed] = outcomes;
		if (printed !== undefined) {
			process.exit(printed.exitCode);
		}
		return telemetry;
	}
}

Object.freeze(MainCli);
MainCli.start();
