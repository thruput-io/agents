import { Effect, Match } from "effect";
import { Acknowledgement } from "./acknowledgement.ts";
import { Back } from "./back.ts";
import { Forward } from "./forward.ts";
import type { Instructions } from "./instructions.ts";
import { Ledger } from "./ledger.ts";
import type { NoPage } from "./no-page.ts";
import type { NotAcknowledged } from "./not-acknowledged.ts";
import type { NotAssigned } from "./not-assigned.ts";
import type { Page } from "./page.ts";
import type { PageView } from "./page-view.ts";
import { ProbeProgress } from "./probe-progress.ts";
import type { Rule } from "./rule.ts";
import type { Task } from "./task.ts";
import { Verdict } from "./verdict.ts";

type Entry = Acknowledgement | Verdict | Forward | Back;

const isAcknowledgement = (entry: Entry): entry is Acknowledgement =>
	entry instanceof Acknowledgement;
const isVerdict = (entry: Entry): entry is Verdict => entry instanceof Verdict;
const isForward = (entry: Entry): entry is Forward => entry instanceof Forward;
const isBack = (entry: Entry): entry is Back => entry instanceof Back;

class Assignment {
	private readonly task: Task;
	private readonly progress: ProbeProgress;

	private constructor(task: Task, progress: ProbeProgress) {
		this.task = task;
		this.progress = progress;
		Object.freeze(this);
	}

	static of(task: Task): Assignment {
		return new Assignment(task, ProbeProgress.unacknowledged());
	}

	static restored(task: Task, progress: ProbeProgress): Assignment {
		return new Assignment(task, progress);
	}

	instructions(): Instructions {
		return this.task.instructions();
	}

	acknowledged(): Effect.Effect<Assignment, NotAcknowledged> {
		return this.progress.requireAcknowledged(this);
	}

	rules(): Effect.Effect<readonly Rule[], NotAcknowledged> {
		return this.progress.requireAcknowledged(this.task.rules());
	}

	accept(
		verdict: Verdict,
	): Effect.Effect<Verdict, NotAcknowledged | NotAssigned> {
		return this.rules().pipe(
			Effect.flatMap(
				(rules: readonly Rule[]): Effect.Effect<Verdict, NotAssigned> =>
					verdict.among(rules),
			),
		);
	}

	pageIn(
		pages: readonly Page[],
	): Effect.Effect<PageView, NotAcknowledged | NoPage> {
		return this.progress.pageIn(pages);
	}

	standing(): Effect.Effect<readonly Rule[], Instructions> {
		return this.rules().pipe(
			Effect.map((): readonly Rule[] => this.ledger().remaining()),
			Effect.mapError((): Instructions => this.task.instructions()),
		);
	}

	ledger(): Ledger {
		return Ledger.of(
			this.progress
				.verdicts()
				.reduce(
					(rules: readonly Rule[], verdict: Verdict): readonly Rule[] =>
						verdict.remainingFrom(rules),
					this.task.rules(),
				),
			this.progress.verdicts(),
		);
	}

	after(entry: Entry, pages: readonly Page[]): Assignment {
		return new Assignment(
			this.task,
			Match.value(entry).pipe(
				Match.when(
					isAcknowledgement,
					(): ProbeProgress => this.progress.withAcknowledgement(),
				),
				Match.when(
					isVerdict,
					(verdict: Verdict): ProbeProgress =>
						this.progress.withVerdict(verdict),
				),
				Match.when(
					isForward,
					(): ProbeProgress => this.progress.withForward(pages),
				),
				Match.when(isBack, (): ProbeProgress => this.progress.withBack()),
				Match.exhaustive,
			),
		);
	}
}

export type { Entry };
export { Assignment };
