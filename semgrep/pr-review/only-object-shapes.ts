import type { Effect } from "effect";
import type { HostError, NotValid } from "../tools/pr-review/src/domain/errors.ts";
import type { Page } from "../tools/pr-review/src/domain/page.ts";
import type { TargetUrl } from "../tools/pr-review/src/domain/target-url.ts";

// ruleid: only-object-shapes
type PrimitiveAlias = string;

// ruleid: only-object-shapes
type DomainTupleAlias = readonly [TargetUrl, Page];

// ruleid: only-object-shapes
type PrimitiveTupleAlias = readonly [string, number];

// ruleid: only-object-shapes
type RawArrayAlias = readonly Page[];

// ruleid: only-object-shapes
type BagAlias = { readonly page: Page };

// ruleid: only-object-shapes
type ClosureAlias = (page: Page) => Page;

// ruleid: only-object-shapes
type UtilityAlias = Pick<Page, never>;

// ruleid: only-object-shapes
type GenericAlias<T> = T;

// ok: only-object-shapes
type SumOfObjects = NotValid | HostError;

// ruleid: only-object-shapes
interface NotValidCases<Result> {
	readonly notValid: () => Result;
}

const FakeDomainError = {
	of: (fn: Page): Page => fn,
};

// ruleid: only-object-shapes
const FakeNotValid = FakeDomainError.of(
	// ruleid: only-object-shapes
	(<Result>(cases: NotValidCases<Result>): Result => cases.notValid()) as unknown as Page,
);

// ruleid: only-object-shapes
type FakeNotValidType = typeof FakeNotValid;

// ruleid: only-object-shapes
const COLON_CODE = 58;

// ruleid: only-object-shapes
const FLAG_LITERAL = true;

// ruleid: only-object-shapes
const TEXT_LITERAL = "surface";

// ruleid: only-object-shapes
const REGEX_LITERAL = /abc/u;

// ruleid: only-object-shapes
const badParam = (raw: string): Page => raw as unknown as Page;

// ruleid: only-object-shapes
const badTupleParam = (pair: readonly [TargetUrl, Page]): Page => pair[1];

// ruleid: only-object-shapes
const badArrayParam = (pages: readonly Page[]): Page => pages[0] as Page;

// ruleid: only-object-shapes
const badBagParam = (bag: { readonly page: Page }): Page => bag.page;

// ruleid: only-object-shapes
const badCallbackParam = (fn: (page: Page) => Page, page: Page): Page => fn(page);

// ruleid: only-object-shapes
const badReturn = (page: Page): boolean => {
	void page;
	// ruleid: only-object-shapes
	return false;
};

// ruleid: only-object-shapes
const badBytes = (bytes: Uint8Array): Page => bytes as unknown as Page;

// ok: only-object-shapes
const goodSync = (url: TargetUrl, page: Page): Page => {
	void url;
	return page;
};

// ok: only-object-shapes
const goodAsync = (page: Page): Promise<Page> => Promise.resolve(page);

// ok: only-object-shapes
const goodVoid = (page: Page): Promise<void> => {
	void page;
	return Promise.resolve();
};

// ok: only-object-shapes
const goodEffect = (
	page: Page,
): Effect.Effect<Page, NotValid | HostError> => page as unknown as Effect.Effect<Page, NotValid | HostError>;

class SampleBox {
	// ruleid: only-object-shapes
	private readonly count: number;
	// ok: only-object-shapes
	private readonly page: Page;

	private constructor(page: Page, other: Page) {
		this.count = other as unknown as number;
		this.page = page;
	}

	// ruleid: only-object-shapes
	badMethod(flag: boolean): Page {
		void flag;
		void this.count;
		return this.page;
	}

	// ruleid: only-object-shapes
	unwrap<Result>(render: (page: Page) => Result): Result {
		return render(this.page);
	}

	// ok: only-object-shapes
	goodMethod(other: TargetUrl): Page {
		void other;
		return this.page;
	}
}

interface BadPort {
	// ruleid: only-object-shapes
	readonly badPort: (raw: string) => Page;
}

interface GoodPort {
	// ok: only-object-shapes
	readonly goodPort: (url: TargetUrl) => Effect.Effect<Page, NotValid>;
}

// ruleid: only-object-shapes
const badConst: Page = [FakeNotValid] as unknown as Page;

// ok: only-object-shapes
const goodConst: Page = FakeDomainError.of(FakeNotValid);

export type {
	BadPort,
	BagAlias,
	ClosureAlias,
	DomainTupleAlias,
	FakeNotValidType,
	GenericAlias,
	GoodPort,
	NotValidCases,
	PrimitiveAlias,
	PrimitiveTupleAlias,
	RawArrayAlias,
	SumOfObjects,
	UtilityAlias,
};
export {
	badArrayParam,
	badBagParam,
	badBytes,
	badCallbackParam,
	badConst,
	badParam,
	badReturn,
	badTupleParam,
	COLON_CODE,
	FakeNotValid,
	FLAG_LITERAL,
	goodAsync,
	goodConst,
	goodEffect,
	goodSync,
	goodVoid,
	REGEX_LITERAL,
	SampleBox,
	TEXT_LITERAL,
};
