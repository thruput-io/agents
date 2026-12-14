import { Buffer } from "node:buffer";
import { join } from "node:path";
import { Effect } from "effect";
import {
	type ProbeEntry,
	type ProbeId,
	ProbeSurface,
	type ProbesFile,
	type Rules,
	type Verdict,
} from "../generated/domain/domain.g.ts";
import { NotAssigned } from "./errors.ts";
import { Instructions } from "./instructions.ts";
import { LedgerImpl, type LedgerOps } from "./ledger.ts";
import type { Persistence } from "./persistance.ts";

interface ProbeDir {
	ledger: () => LedgerOps;
	assign: (
		verdict: Verdict,
		rules: Rules,
	) => Effect.Effect<Verdict, NotAssigned>;
	instructions: (probes: ProbesFile, usage: readonly string[]) => Instructions;
}

const contextFor = (entry: ProbeEntry, directory: string): string => {
	if (entry.surface === ProbeSurface.enum.repo) {
		return `${entry.task}\nRepository: ${join(directory, "repo")}`;
	}
	return entry.task;
};

class ProbeImpl implements ProbeDir {
	private readonly ruleGroup: ProbeId;
	private readonly directory: string;
	private readonly ops: LedgerOps;

	constructor(
		[ruleGroup, directory]: readonly [ProbeId, string],
		ledgerFile: URL,
		persistence: Persistence,
	) {
		this.ruleGroup = ruleGroup;
		this.directory = directory;
		this.ops = new LedgerImpl(ruleGroup, ledgerFile, persistence);
	}

	ledger(): LedgerOps {
		return this.ops;
	}

	assign(verdict: Verdict, rules: Rules): Effect.Effect<Verdict, NotAssigned> {
		if (
			rules.rules.some(
				(rule) => rule.group === this.ruleGroup && rule.id === verdict.ruleId,
			)
		) {
			return Effect.succeed(verdict);
		}
		return Effect.fail(NotAssigned);
	}

	instructions(probes: ProbesFile, usage: readonly string[]): Instructions {
		const entry = probes.probes.find((item) => item.id === this.ruleGroup);
		if (entry === undefined) {
			return Instructions.of([[], "", [], ""]);
		}
		const handle = Buffer.from(`${entry.id}\n${this.directory}`).toString(
			"base64url",
		);
		return Instructions.of([
			[...probes.workflow, ...entry.workflow],
			contextFor(entry, this.directory),
			usage.map((line) => line.replaceAll("<probe>", handle)),
			probes.acknowledgementRequest,
		]);
	}
}

export type { ProbeDir };
export { ProbeImpl };
