import { Effect } from "effect";
import { Forward } from "./forward.ts";
import { NoPage } from "./no-page.ts";
import type { Page } from "./page.ts";
import { PageView } from "./page-view.ts";

class Cursor {
	private readonly index: readonly Forward[];

	private constructor(index: readonly Forward[]) {
		this.index = index;
		Object.freeze(this);
	}

	static start(): Cursor {
		return new Cursor([]);
	}

	static at(steps: readonly Forward[]): Cursor {
		return new Cursor(steps);
	}

	steps(): readonly Forward[] {
		return this.index;
	}

	pageIn(pages: readonly Page[]): Effect.Effect<PageView, NoPage> {
		if (this.index.length === 0) {
			return Effect.fail(NoPage.create());
		}

		return Effect.fromNullishOr(pages[this.index.length - 1]).pipe(
			Effect.map(
				(page: Page): PageView => PageView.of(page, this.index, pages),
			),
			Effect.mapError((): NoPage => NoPage.create()),
		);
	}

	forward(pages: readonly Page[]): Cursor {
		if (this.index.length > pages.length) {
			return this;
		}

		return new Cursor([...this.index, Forward.create()]);
	}

	back(): Cursor {
		if (this.index.length === 0) {
			return this;
		}

		return new Cursor(this.index.slice(0, -1));
	}
}

export { Cursor };
