import { Effect } from "effect";
import type {
	Assignment,
	Definition,
	Glossary,
	Instructions,
	NoReview,
	NotAcknowledged,
	NotDefined,
	Probe,
	ReviewStore,
	Rule,
	Term,
} from "../../domain/index.ts";

class BriefingController {
	private readonly store: ReviewStore;
	private readonly glossary: Glossary;

	private constructor(store: ReviewStore, glossary: Glossary) {
		this.store = store;
		this.glossary = glossary;
	}

	static over(store: ReviewStore, glossary: Glossary): BriefingController {
		return new BriefingController(store, glossary);
	}

	instructions(probe: Probe): Effect.Effect<Instructions, NoReview> {
		return this.store
			.ofProbe(probe)
			.pipe(
				Effect.map(
					(assignment: Assignment): Instructions => assignment.instructions(),
				),
			);
	}

	rules(
		probe: Probe,
	): Effect.Effect<readonly Rule[], NoReview | NotAcknowledged> {
		return this.store
			.ofProbe(probe)
			.pipe(
				Effect.flatMap(
					(
						assignment: Assignment,
					): Effect.Effect<readonly Rule[], NotAcknowledged> =>
						assignment.rules(),
				),
			);
	}

	define(
		probe: Probe,
		term: Term,
	): Effect.Effect<Definition, NoReview | NotDefined> {
		return this.store
			.ofProbe(probe)
			.pipe(
				Effect.flatMap(
					(): Effect.Effect<Definition, NotDefined> =>
						this.glossary.definitionOf(term),
				),
			);
	}
}

export { BriefingController };
