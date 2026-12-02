import type { Page } from "../domain/page.ts";
import type { Session } from "../domain/session.ts";
import type { TargetUrl } from "../domain/target-url.ts";
import { Review } from "./review.ts";
import type { Rules } from "./rules.ts";

class Change {
	private readonly url: TargetUrl;
	private readonly session: Session;
	private readonly pages: readonly Page[];

	private constructor(
		url: TargetUrl,
		session: Session,
		pages: readonly Page[],
	) {
		this.url = url;
		this.session = session;
		this.pages = pages;
		Object.freeze(this);
	}

	static of(url: TargetUrl, session: Session, pages: readonly Page[]): Change {
		return new Change(url, session, pages);
	}

	started<Result>(
		read: (url: TargetUrl, session: Session, pages: readonly Page[]) => Result,
	): Result {
		return read(this.url, this.session, this.pages);
	}

	inSession(): Session {
		return this.session;
	}

	review(rules: Rules): Review {
		return Review.of(this.url, this.pages, rules.probesIn(this.session));
	}
}

export { Change };
