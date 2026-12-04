import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { Change } from "./change.ts";
import type { PackagedChange } from "./packaged-change.ts";
import type { Rule } from "./rule.ts";
import type { Rules } from "./rules.ts";
import {
	glossarySample,
	probeSample,
	ruleSample,
	sessionSample,
	taskSample,
	urlSample,
	workdirSample,
} from "./sample.test-support.ts";
import type { Session } from "./session.ts";
import type { Probes } from "./task.ts";

const session: Session = sessionSample();
const purpose: Rule = ruleSample("Stated purpose");
const probes: Probes = [taskSample(probeSample("probe-1"), [purpose])];

it("a packaged change unpacks to a change holding its session", () => {
	const packaged: PackagedChange = {
		unpackTo: (): Effect.Effect<Change> =>
			Effect.succeed(Change.of(urlSample(), session, [])),
	};
	const unpacked = Effect.runSync(packaged.unpackTo(workdirSample()));

	assert.deepEqual(
		unpacked.started((target, inSession, pages) => ({
			url: target,
			session: inSession,
			pages,
		})),
		{
			url: urlSample(),
			session,
			pages: [],
		},
	);
	assert.equal(unpacked.inSession(), session);
});

it("a change starts a review with the probes of the session it holds", () => {
	const asked: Session[] = [];
	const rules: Rules = {
		probesIn: (inSession: Session): Probes => {
			asked.push(inSession);

			return probes;
		},
		probesBeside: (): Probes => [],
		glossary: glossarySample,
	};
	const review = Change.of(urlSample(), session, []).review(rules);

	assert.deepEqual(
		[asked, review.status().remaining()],
		[[session], [purpose]],
	);
});
