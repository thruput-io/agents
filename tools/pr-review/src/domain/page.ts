import { Effect } from "effect";
import { NotValid } from "./not-valid.ts";

const texts = new WeakMap<Page, string>();

class Page {
	private constructor() {
		Object.freeze(this);
	}

	static create(): Page {
		return new Page();
	}
}

const pageCodec = {
	decode: (text: string): Page => {
		const page = Page.create();
		texts.set(page, text);

		return page;
	},
	encode: (page: Page): Effect.Effect<string, NotValid> =>
		Effect.fromNullishOr(texts.get(page)).pipe(
			Effect.mapError((): NotValid => NotValid.create()),
		),
};

export { Page, pageCodec };
