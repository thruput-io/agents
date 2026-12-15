import { Effect } from "effect";
import type {
	ProbeId,
	ProbesFile,
	Rules,
	Verdict,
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
			return Instructions.of([
				[],
				probes.acknowledgementRequest,
				[],
				probes.acknowledgementRequest,
			]);
		}
		return Instructions.bound(
			[
				[...probes.workflow, ...entry.workflow],
				entry.task,
				usage,
				probes.acknowledgementRequest,
			],
			[entry.id, this.directory, entry.surface],
		);
	}
}

export type { ProbeDir };
export { ProbeImpl };
