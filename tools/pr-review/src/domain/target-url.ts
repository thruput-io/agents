import type { TargetUrl as TargetUrlShape } from "../generated/domain/target-url.g.ts";

class TargetUrl {
	private readonly address: TargetUrlShape["address"];

	private constructor(shape: TargetUrlShape) {
		this.address = shape.address;
		Object.freeze(this);
	}

	static of(shape: TargetUrlShape): TargetUrl {
		return new TargetUrl(shape);
	}

	static shapeOf(url: TargetUrl): TargetUrlShape {
		return { address: url.address };
	}
}

export { TargetUrl };
