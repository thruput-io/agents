import type { Forward } from "./forward.ts";
import type { Page } from "./page.ts";

class PageView {
	private readonly current: Page;
	private readonly position: readonly Forward[];
	private readonly count: readonly Forward[];

	private constructor(
		page: Page,
		steps: readonly Forward[],
		total: readonly Forward[],
	) {
		this.current = page;
		this.position = steps;
		this.count = total;
		Object.freeze(this);
	}

	static of(
		page: Page,
		steps: readonly Forward[],
		total: readonly Forward[],
	): PageView {
		return new PageView(page, steps, total);
	}

	page(): Page {
		return this.current;
	}

	steps(): readonly Forward[] {
		return this.position;
	}

	total(): readonly Forward[] {
		return this.count;
	}
}

export { PageView };
