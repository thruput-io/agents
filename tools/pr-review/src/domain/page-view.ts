import type { Forward } from "./forward.ts";
import type { Page } from "./page.ts";

class PageView {
	private readonly heldPage: Page;
	private readonly heldSteps: readonly Forward[];
	private readonly heldPages: readonly Page[];

	private constructor(
		page: Page,
		steps: readonly Forward[],
		pages: readonly Page[],
	) {
		this.heldPage = page;
		this.heldSteps = steps;
		this.heldPages = pages;
		Object.freeze(this);
	}

	static of(
		page: Page,
		steps: readonly Forward[],
		pages: readonly Page[],
	): PageView {
		return new PageView(page, steps, pages);
	}

	page(): Page {
		return this.heldPage;
	}

	steps(): readonly Forward[] {
		return this.heldSteps;
	}

	pages(): readonly Page[] {
		return this.heldPages;
	}
}

export { PageView };
