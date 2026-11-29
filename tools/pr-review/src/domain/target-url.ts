import type { TargetUrl as TargetUrlShape } from "../generated/domain/target-url.g.ts";

class TargetUrl {
	declare private readonly address: TargetUrlShape["address"];

	private constructor(shape: TargetUrlShape) {
		this.address = shape.address;
		Object.freeze(this);
	}
}

export { TargetUrl };
