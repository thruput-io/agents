import type { Probe as ProbeShape } from "../generated/domain/probe.g.ts";

class Probe {
	private readonly token: ProbeShape["token"];

	private constructor(shape: ProbeShape) {
		this.token = shape.token;
		Object.freeze(this);
	}

	static of(shape: ProbeShape): Probe {
		return new Probe(shape);
	}

	static shapeOf(probe: Probe): ProbeShape {
		return { token: probe.token };
	}

	selectFrom<Item>(
		pairs: readonly (readonly [Probe, Item])[],
	): readonly Item[] {
		return pairs
			.filter(([owner]) => owner.token === this.token)
			.map(([, item]) => item);
	}
}

export { Probe };
