import type { Page as PageShape } from "../generated/domain/page.g.ts";

class Page {
	declare private readonly text: PageShape["text"];

	private constructor(shape: PageShape) {
		this.text = shape.text;
		Object.freeze(this);
	}
}

export { Page };
