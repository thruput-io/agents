// ruleid: no-primitive-leakage
import { Buffer } from "node:buffer";
import type { z } from "zod";
import type { Page } from "../tools/pr-review/src/domain/page.ts";
import type { TargetUrl } from "../tools/pr-review/src/domain/target-url.ts";

// ruleid: no-primitive-leakage
const rawPath = (path: string): Page => path as unknown as Page;

// ruleid: no-primitive-leakage
type Extracted = ReturnType<typeof rawPath>;

// ruleid: no-primitive-leakage
type ParamExtracted = Parameters<typeof rawPath>[0];

// ruleid: no-primitive-leakage
type NonNullExtracted = NonNullable<Page | undefined>;

// ruleid: no-primitive-leakage
type IndexedExtracted = { readonly id: Page }["id"];

// ruleid: no-primitive-leakage
type KeyExtracted = keyof { readonly id: Page };

interface RawInterface {
	// ruleid: no-primitive-leakage
	readonly name: string;
}

// ruleid: no-primitive-leakage
type TextTriple = readonly [string, string, string];

// ruleid: no-primitive-leakage
type DiffRun = readonly [boolean, readonly string[]];

// ruleid: no-primitive-leakage
type OidBox = readonly [string];

// ruleid: no-primitive-leakage
type ByteTuple = readonly [Page, Uint8Array];

// ruleid: no-primitive-leakage
type MultiLineTuple = readonly [
	TargetUrl,
	string,
];

// ok: no-primitive-leakage
type DomainTuple = readonly [TargetUrl, Page];

// ruleid: no-primitive-leakage
const inlineExtracted = (param: NonNullable<Page | undefined>): Page => param;

const castLeakage = (page: Page): readonly [unknown, unknown] => [
	// ruleid: no-primitive-leakage
	page as unknown as string | undefined,
	// ruleid: no-primitive-leakage
	page as unknown as readonly string[],
];

// ruleid: no-primitive-leakage
const rawZod = (zod: typeof z): z.ZodString => zod.string();

// ruleid: no-primitive-leakage
const promised = (): Promise<string> => Promise.resolve("ok");

const manualParse = (address: TargetUrl): void => {
	// ruleid: no-primitive-leakage
	const coerced = Number(address);
	// ruleid: no-primitive-leakage
	const idx = String(coerced).indexOf("@");
	// ruleid: no-primitive-leakage
	String(idx).substring(0, 1);
	// ruleid: no-primitive-leakage
	const trimmed = String(idx).trim();
	// ruleid: no-primitive-leakage
	trimmed.replaceAll("a", "b");
	// ruleid: no-primitive-leakage
	Buffer.from(trimmed);
};

// ok: no-primitive-leakage
const typed = (url: TargetUrl, page: Page): Page => page;

export type {
	ByteTuple,
	DiffRun,
	DomainTuple,
	Extracted,
	IndexedExtracted,
	KeyExtracted,
	MultiLineTuple,
	NonNullExtracted,
	OidBox,
	ParamExtracted,
	RawInterface,
	TextTriple,
};
export {
	castLeakage,
	inlineExtracted,
	manualParse,
	promised,
	rawPath,
	rawZod,
	typed,
};
