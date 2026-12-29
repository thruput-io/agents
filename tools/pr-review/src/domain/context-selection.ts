import type { RequestedContextOutput } from "../generated/domain/domain.g.ts";

interface ContextSelectionTarget {
	readonly acceptRequested: (requested: RequestedContextOutput) => void;
}

const freezeRequested = (
	requested: RequestedContextOutput,
): RequestedContextOutput => {
	const paths = Array.from(requested.paths);
	Object.freeze(paths);
	return Object.freeze({ paths });
};

class ContextSelection {
	private readonly requested: RequestedContextOutput;

	private constructor(requested: RequestedContextOutput) {
		this.requested = freezeRequested(requested);
		Object.freeze(this);
	}

	static of(requested: RequestedContextOutput): ContextSelection {
		return new ContextSelection(requested);
	}

	deliverTo(target: ContextSelectionTarget): void {
		target.acceptRequested(this.requested);
	}
}

export { ContextSelection };
