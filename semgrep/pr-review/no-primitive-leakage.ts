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
type NonNullExtracted = NonNullable<string | undefined>;

// ruleid: no-primitive-leakage
type IndexedExtracted = { readonly id: string }["id"];

interface RawInterface {
	// ruleid: no-primitive-leakage
	readonly name: string;
}

// ruleid: no-primitive-leakage
const rawZod = (zod: typeof z): z.ZodString => zod.string();

// ruleid: no-primitive-leakage
const promised = (): Promise<string> => Promise.resolve("ok");

const manualParse = (
	address: TargetUrl,
): void => {
	// ruleid: no-primitive-leakage
	const coerced = Number(address);
	// ruleid: no-primitive-leakage
	const idx = String(coerced).indexOf("@");
	// ruleid: no-primitive-leakage
	String(idx).substring(0, 1);
};

// ok: no-primitive-leakage
const typed = (url: TargetUrl, page: Page): Page => page;

export type {
	Extracted,
	IndexedExtracted,
	NonNullExtracted,
	ParamExtracted,
	RawInterface,
};
export { manualParse, promised, rawPath, rawZod, typed };
