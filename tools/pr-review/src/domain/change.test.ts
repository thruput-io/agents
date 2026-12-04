import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { Archive } from "./archive.ts";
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
} from "./sample.test-support.ts";
import type { Session } from "./session.ts";
import type { Probes } from "./task.ts";

const session: Session = sessionSample();
const purpose: Rule = ruleSample("Stated purpose");
const probes: Probes = [taskSample(probeSample("probe-1"), [purpose])];

const encoder = new TextEncoder();

it("a packaged change carries its target URL and base/head zip archives", () => {
	const baseBytes = encoder.encode("base");
	const headBytes = encoder.encode("head");
	const base = Archive.of(baseBytes);
	const head = Archive.of(headBytes);
	const url = urlSample();
	const packaged: PackagedChange = {
		readArchives: (): Effect.Effect<readonly [typeof url, Archive, Archive]> =>
			Effect.succeed([url, base, head]),
	};
	const [readUrl, readBase, readHead] = Effect.runSync(packaged.readArchives());

	assert.deepEqual(
		[
			readUrl,
			readBase.readBytes((bytes) => [...bytes]),
			readHead.readBytes((bytes) => [...bytes]),
		],
		[url, [...baseBytes], [...headBytes]],
	);
});

it("a change holds its session and starts a review with the probes of that session", () => {
	const asked: Session[] = [];
	const rules: Rules = {
		probesIn: (inSession: Session): Probes => {
			asked.push(inSession);

			return probes;
		},
		probesBeside: (): Probes => [],
		glossary: glossarySample,
	};
	const change = Change.of(urlSample(), session, []);
	const review = change.review(rules);

	assert.deepEqual(
		[change.inSession(), asked, review.status().remaining()],
		[session, [session], [purpose]],
	);
});
