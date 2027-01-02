#!/usr/bin/env node
import { Buffer } from "node:buffer";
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
import { loadGovernance } from "../../persistence/governance.ts";
import { sessionStores } from "../../persistence/session-stores.ts";
import { AgentFactory } from "../../runtime/agent-factory.ts";
import type { CommandSpan, TracedRun } from "../../runtime/command-span.ts";
import { Telemetry } from "../../runtime/telemetry.ts";
import { TracedHost } from "../../runtime/traced-host.ts";
import { readEnv } from "../common/env.ts";
import { ProbeHandle } from "../common/probe-handle.ts";
import { type Printed, run } from "../common/runner.ts";
import { probeUsage, subTool } from "./sub-commands.ts";

class ProbeCli implements TracedRun {
	private readonly outcomes: Printed[];

	private constructor(spec: Readonly<{ readonly outcomes: Printed[] }>) {
		this.outcomes = spec.outcomes;
		Object.freeze(this);
	}

	private static async runCommand(): Promise<Printed> {
		const gh = AccessToken.from(await Effect.runPromise(readEnv("GH_TOKEN")));
		const ado = AccessToken.from(
			await Effect.runPromise(readEnv("AZURE_DEVOPS_EXT_PAT")),
		);
		const probeHandle = ProbeHandle.from(
			await Effect.runPromise(readEnv("REVIEW_PROBE")),
		);
		const governance: Governance = await Effect.runPromise(
			loadGovernance(resolve(import.meta.dirname, "../..")),
		);
		return Effect.runPromise(
			run(
				subTool(probeHandle, {
					briefing: BriefingController.over({ governance, usage: probeUsage }),
					context: ContextController.over(sessionStores.contexts),
					paging: PagingController.over(sessionStores.changes),
					progress: ProgressController.over({
						ledgers: sessionStores.ledgers,
						surfaces: sessionStores.changes,
						governance,
						host: TracedHost.over(Hosts.create(gh, ado)),
						subAgentOf: AgentFactory.subAgent,
					}),
				}),
				process.argv.slice(2),
			),
		);
	}

	async run(span: CommandSpan): Promise<CommandSpan> {
		const printed = await ProbeCli.runCommand();
		const bytes = Buffer.from(printed.line, "utf8");
		if (printed.exitCode === 0) {
			span.completeOk(bytes);
		} else {
			span.completeFailure(bytes);
		}
		await new Promise<void>((flushed) => {
			process.stdout.write(printed.line, () => flushed());
		});
		this.outcomes.push(printed);
		return span;
	}

	static async start(): Promise<Telemetry> {
		const telemetry = await Effect.runPromise(Telemetry.forProbe());
		const outcomes: Printed[] = [];
		await telemetry.trace(new ProbeCli({ outcomes }));
		await telemetry.shutdown();
		const [printed] = outcomes;
		if (printed !== undefined) {
			process.exit(printed.exitCode);
		}
		return telemetry;
	}
}

Object.freeze(ProbeCli);
ProbeCli.start();
