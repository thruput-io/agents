import type { Anchor } from "./anchor.ts";

interface SurfaceLineCases<Result> {
	added: (anchor: Anchor, text: string) => Result;
	removed: (anchor: Anchor, text: string) => Result;
	context: (baseAnchor: Anchor, headAnchor: Anchor, text: string) => Result;
}

class SurfaceLine {
	private readonly dispatch: <Result>(
		cases: SurfaceLineCases<Result>,
	) => Result;

	private constructor(
		dispatch: <Result>(cases: SurfaceLineCases<Result>) => Result,
	) {
		this.dispatch = dispatch;
		Object.freeze(this);
	}

	static added(anchor: Anchor, text: string): SurfaceLine {
		return new SurfaceLine(
			<Result>(cases: SurfaceLineCases<Result>): Result =>
				cases.added(anchor, text),
		);
	}

	static removed(anchor: Anchor, text: string): SurfaceLine {
		return new SurfaceLine(
			<Result>(cases: SurfaceLineCases<Result>): Result =>
				cases.removed(anchor, text),
		);
	}

	static context(
		baseAnchor: Anchor,
		headAnchor: Anchor,
		text: string,
	): SurfaceLine {
		return new SurfaceLine(
			<Result>(cases: SurfaceLineCases<Result>): Result =>
				cases.context(baseAnchor, headAnchor, text),
		);
	}

	fold<Result>(cases: SurfaceLineCases<Result>): Result {
		return this.dispatch(cases);
	}
}

export { SurfaceLine };
