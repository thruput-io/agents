import type { Rule } from "../generated/domain/domain.g.ts";

class ProbeStanding {
	private readonly unjudged: readonly Rule[];
	private readonly doneCount: number;
	private readonly totalCount: number;
	private readonly secondsLeft: number;

	private constructor(
		unjudged: readonly Rule[],
		[doneCount, totalCount]: readonly [number, number],
		secondsLeft: number,
	) {
		this.unjudged = Object.freeze([...unjudged]);
		this.doneCount = doneCount;
		this.totalCount = totalCount;
		this.secondsLeft = secondsLeft;
		Object.freeze(this);
	}

	static of(
		unjudged: readonly Rule[],
		counts: readonly [number, number],
		secondsLeft: number,
	): ProbeStanding {
		return new ProbeStanding(unjudged, counts, secondsLeft);
	}

	remaining(): readonly Rule[] {
		return this.unjudged;
	}

	completed(): number {
		return this.doneCount;
	}

	total(): number {
		return this.totalCount;
	}

	secondsRemaining(): number {
		return this.secondsLeft;
	}
}

export { ProbeStanding };
