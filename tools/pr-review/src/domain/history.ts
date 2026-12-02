import type { Page } from "./page.ts";
import type { Probe } from "./probe.ts";
import { type Recorded, Review } from "./review.ts";
import type { TargetUrl } from "./target-url.ts";
import type { Probes } from "./task.ts";

type Happened = readonly [Probe, Recorded];

class History {
	private readonly url: TargetUrl;
	private readonly pages: readonly Page[];
	private readonly happened: readonly Happened[];

	private constructor(
		url: TargetUrl,
		pages: readonly Page[],
		happened: readonly Happened[],
	) {
		this.url = url;
		this.pages = pages;
		this.happened = happened;
		Object.freeze(this);
	}

	static of(
		url: TargetUrl,
		pages: readonly Page[],
		happened: readonly Happened[],
	): History {
		return new History(url, pages, happened);
	}

	reviewOf(probes: Probes): Review {
		return Review.of(this.url, this.pages, probes).after(this.happened);
	}

	recorded<Result>(
		read: (
			url: TargetUrl,
			pages: readonly Page[],
			happened: readonly Happened[],
		) => Result,
	): Result {
		return read(this.url, this.pages, this.happened);
	}
}

export type { Happened };
export { History };
