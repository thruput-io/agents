import { Effect } from "effect";
import type { HostError, NotValid } from "../../tools/pr-review/src/domain/errors.ts";
import type { Page } from "../../tools/pr-review/src/domain/page.ts";
import type { TargetUrl } from "../../tools/pr-review/src/domain/target-url.ts";

// ok: no-primitive-leakage
type SumOfObjects = NotValid | HostError;

// ok: no-primitive-leakage
interface GoodPort {
	// ok: no-primitive-leakage
	step(url: TargetUrl): Page;
	// ok: no-primitive-leakage
	readonly load: (url: TargetUrl) => Effect.Effect<Page, NotValid | HostError>;
}

// ok: no-primitive-leakage
class GoodBox {
	// ok: no-primitive-leakage
	private readonly page: Page;
	// ok: no-primitive-leakage
	private readonly count: number;

	// ok: no-primitive-leakage
	private constructor(page: Page, count: number) {
		// ok: no-primitive-leakage
		Object.freeze(this);
		this.page = page;
		this.count = count;
	}

	// ok: no-primitive-leakage
	static of(page: Page): GoodBox {
		// ok: no-primitive-leakage
		return new GoodBox(page, 1);
	}

	// ok: no-primitive-leakage
	private stepCount(): number {
		// ok: no-primitive-leakage
		return this.count + 1;
	}

	// ok: no-primitive-leakage
	next(url: TargetUrl): GoodBox {
		void url;
		// ok: no-primitive-leakage
		return new GoodBox(this.page, this.stepCount());
	}

	// ok: no-primitive-leakage
	load(): Effect.Effect<Page, NotValid | HostError> {
		// ok: no-primitive-leakage
		return Effect.succeed(this.page);
	}

	// ok: no-primitive-leakage
	fetch(): Promise<Page> {
		return Promise.resolve(this.page);
	}
}

// ruleid: no-primitive-leakage
type BadPrimitive = string;
// ruleid: no-primitive-leakage
type BadTuple = readonly [TargetUrl, Page];
// ruleid: no-primitive-leakage
type BadArray = readonly Page[];
// ruleid: no-primitive-leakage
type BadBag = { readonly page: Page };
// ruleid: no-primitive-leakage
type BadClosure = (page: Page) => Page;
// ruleid: no-primitive-leakage
type BadUtility = Pick<Page, never>;
// ruleid: no-primitive-leakage
type BadGeneric<T> = T;

interface BadPort {
	// ruleid: no-primitive-leakage
	readonly leakedData: Page;
	// ruleid: no-primitive-leakage
	mutableArrow: (url: TargetUrl) => Page;
	// ruleid: no-primitive-leakage
	untypedMethod(url: TargetUrl);
	// ruleid: no-primitive-leakage
	readonly badVoid: (url: TargetUrl) => void;
	// ruleid: no-primitive-leakage
	readonly badEffectPrim: (url: TargetUrl) => Effect.Effect<string, NotValid>;
}

class BadBox {
	// ruleid: no-primitive-leakage
	readonly publicReadonly: Page;
	// ruleid: no-primitive-leakage
	private mutablePrivate: Page;

	// ruleid: no-primitive-leakage
	constructor(page: Page) {
		this.publicReadonly = page;
		this.mutablePrivate = page;
	}

	// ruleid: no-primitive-leakage
	get exposed(): Page {
		return this.mutablePrivate;
	}

	// ruleid: no-primitive-leakage
	missingReturnType() {
		return this.mutablePrivate;
	}

	// ruleid: no-primitive-leakage
	voidMethod(): void {
		void this.mutablePrivate;
	}

	// ruleid: no-primitive-leakage
	genericMethod<Result>(page: Page): Result {
		return page as unknown as Result;
	}
}

const cStyleOutsideObject = (page: Page): Page => {
	// ruleid: no-primitive-leakage
	void "literal";
	// ruleid: no-primitive-leakage
	void [page];
	// ruleid: no-primitive-leakage
	void { leaked: page };
	// ruleid: no-primitive-leakage
	void (page === page);
	// ruleid: no-primitive-leakage
	void Effect.void;
	// ruleid: no-primitive-leakage
	void new GoodBox(page, 0);
	// ruleid: no-primitive-leakage
	void String(page);
	return page;
};

export type {
	BadArray,
	BadBag,
	BadClosure,
	BadGeneric,
	BadPort,
	BadPrimitive,
	BadTuple,
	BadUtility,
	GoodPort,
	SumOfObjects,
};
export { BadBox, cStyleOutsideObject, GoodBox };
