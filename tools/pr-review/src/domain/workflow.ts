import { Effect } from "effect";
import { NotValid } from "./not-valid.ts";

const stepLists = new WeakMap<Workflow, readonly string[]>();

class Workflow {
	private constructor() {
		Object.freeze(this);
	}

	static create(): Workflow {
		return new Workflow();
	}
}

const workflowCodec = {
	decode: (steps: readonly string[]): Workflow => {
		const workflow = Workflow.create();
		stepLists.set(workflow, [...steps]);

		return workflow;
	},
	encode: (workflow: Workflow): Effect.Effect<string[], NotValid> =>
		Effect.fromNullishOr(stepLists.get(workflow)).pipe(
			Effect.map((steps: readonly string[]): string[] => [...steps]),
			Effect.mapError((): NotValid => NotValid.create()),
		),
};

export { Workflow, workflowCodec };
