import type { Page as PageShape } from "../generated/domain/page.g.ts";

class Page {
	private readonly text: PageShape["text"];

	private constructor(shape: PageShape) {
		this.text = shape.text;
		Object.freeze(this);
	}

	static of(shape: PageShape): Page {
		return new Page(shape);
	}

	static shapeOf(page: Page): PageShape {
		return { text: page.text };
	}
}

export { Page };
