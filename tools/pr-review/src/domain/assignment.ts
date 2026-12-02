import { Effect, Match } from "effect";
import { Acknowledgement } from "./acknowledgement.ts";
import { Back } from "./back.ts";
import { Briefing } from "./briefing.ts";
import { Forward } from "./forward.ts";
import { Happened } from "./happened.ts";
import type { Instructions } from "./instructions.ts";
import { Ledger } from "./ledger.ts";
import { NoPage } from "./no-page.ts";
import type { NotAcknowledged } from "./not-acknowledged.ts";
import type { Page } from "./page.ts";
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
	private readonly happened: Happened;

	private constructor(task: Task, happened: Happened) {
		this.task = task;
		this.happened = happened;
		Object.freeze(this);
	}

	static of(task: Task, pages: readonly Page[]): Assignment {
		return new Assignment(task, Happened.empty(pages));
	}

	briefing(): Briefing {
		return Briefing.of(
			this.task.instructions(),
			this.acknowledged(),
			this.acknowledged().pipe(
				Effect.flatMap(
					(): Effect.Effect<Page, NoPage> =>
						Effect.fromNullishOr(this.happened.cursor().current()).pipe(
							Effect.mapError((): NoPage => NoPage.create()),
						),
				),
			),
		).withGlossary(this.task.glossary());
	}

	standing(): Effect.Effect<readonly Rule[], Instructions> {
		return this.acknowledged().pipe(
			Effect.map((): readonly Rule[] => this.ledger().remaining()),
			Effect.mapError((): Instructions => this.task.instructions()),
		);
	}

	ledger(): Ledger {
		return Ledger.of(
			this.happened
				.verdicts()
				.reduce(
					(rules: readonly Rule[], verdict: Verdict): readonly Rule[] =>
						verdict.remainingFrom(rules),
					this.task.rules(),
				),
			this.happened.verdicts(),
		);
	}

	after(entry: Entry): Assignment {
		return new Assignment(
			this.task,
			Match.value(entry).pipe(
				Match.when(
					isAcknowledgement,
					(sent: Acknowledgement): Happened =>
						this.happened.withAcknowledgement(sent),
				),
				Match.when(
					isVerdict,
					(verdict: Verdict): Happened => this.happened.withVerdict(verdict),
				),
				Match.when(isForward, (): Happened => this.happened.withForward()),
				Match.when(isBack, (): Happened => this.happened.withBack()),
				Match.exhaustive,
			),
		);
	}

	private acknowledged(): Effect.Effect<readonly Rule[], NotAcknowledged> {
		return this.happened.requireAcknowledged(this.task.rules());
	}
}

export type { Entry };
export { Assignment };
