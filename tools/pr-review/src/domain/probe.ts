import type { Probe as ProbeShape } from "../generated/domain/probe.g.ts";

class Probe {
	declare private readonly token: ProbeShape["token"];

	private constructor(shape: ProbeShape) {
		this.token = shape.token;
		Object.freeze(this);
	}

	isSameAs(other: Probe): boolean {
		return this.token === other.token;
	}
}

export { Probe };
