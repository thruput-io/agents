import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { NoPage } from "../../domain/no-page.ts";
import { NotAcknowledged } from "../../domain/not-acknowledged.ts";
import { PageView } from "../../domain/page-view.ts";
import type { ReviewStore } from "../../domain/review-store.ts";
import {
	back,
	forward,
	probe,
	sent,
	storeWithReview,
} from "../common/stand-in.test-support.ts";
import { PagingController } from "./paging-controller.ts";

const acknowledgedStore = (): ReviewStore => {
	const store: ReviewStore = storeWithReview();

	Effect.runSync(store.append(probe, sent));

	return store;
};

it("next fails before the instructions are acknowledged without advancing the page", () => {
	const store: ReviewStore = storeWithReview();
	const paging: PagingController = PagingController.over(store);
	const refused = Effect.runSync(Effect.flip(paging.next(probe, forward)));
	Effect.runSync(store.append(probe, sent));
	const firstPage = Effect.runSync(paging.next(probe, forward));

	assert.equal(refused instanceof NotAcknowledged, true);
	assert.equal(firstPage instanceof PageView, true);
});

it("next answers the first page", () => {
	const answered = PagingController.over(acknowledgedStore()).next(
		probe,
		forward,
	);

	assert.equal(Effect.runSync(answered) instanceof PageView, true);
});

it("next past the last page answers no page", () => {
	const paging: PagingController = PagingController.over(acknowledgedStore());
	const answered = paging
		.next(probe, forward)
		.pipe(Effect.flatMap(() => paging.next(probe, forward)));

	assert.equal(Effect.runSync(Effect.flip(answered)) instanceof NoPage, true);
});

it("prev after next past the last page answers the last page again", () => {
	const paging: PagingController = PagingController.over(acknowledgedStore());
	const answered = paging.next(probe, forward).pipe(
		Effect.flatMap(() => Effect.flip(paging.next(probe, forward))),
		Effect.flatMap(() => paging.prev(probe, back)),
	);

	assert.equal(Effect.runSync(answered) instanceof PageView, true);
});
