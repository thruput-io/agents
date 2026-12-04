import { Buffer } from "node:buffer";
import type { Page } from "../tools/pr-review/src/domain/page.ts";
import type { TargetUrl } from "../tools/pr-review/src/domain/target-url.ts";

// ruleid: no-primitive-leakage
const rawPath = (path: string): Page => path as unknown as Page;

// ruleid: no-primitive-leakage
type Extracted = ReturnType<typeof rawPath>;

// ruleid: no-primitive-leakage
type ParamExtracted = Parameters<typeof rawPath>[0];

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

export type { Extracted, ParamExtracted };
export { manualParse, rawPath, typed };
