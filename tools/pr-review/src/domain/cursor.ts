import type { Page } from "./page.ts";

class Cursor {
	private readonly before: readonly Page[];
	private readonly heldCurrent: readonly Page[];
	private readonly after: readonly Page[];

	private constructor(
		before: readonly Page[],
		current: readonly Page[],
		after: readonly Page[],
	) {
		this.before = before;
		this.heldCurrent = current;
		this.after = after;
		Object.freeze(this);
	}

	static of(pages: readonly Page[]): Cursor {
		return new Cursor([], [], pages);
	}

	current(): Page | undefined {
		return this.heldCurrent[0];
	}

	forward(): Cursor {
		return new Cursor(
			[...this.before, ...this.heldCurrent],
			this.after.slice(0, 1),
			this.after.slice(1),
		);
	}

	back(): Cursor {
		return new Cursor(this.before.slice(0, -1), this.before.slice(-1), [
			...this.heldCurrent,
			...this.after,
		]);
	}
}

export { Cursor };
