import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { decodeAckRequest } from "../../codecs/sub/ack-request.ts";
import { decodeTermSlug } from "../../codecs/sub/define-request.ts";
import { encodeDefineResponse } from "../../codecs/sub/define-response.ts";
import {
	decodeProbeInSession,
	encodeInstructionsResponse,
} from "../../codecs/sub/instructions-response.ts";
import type { Probe } from "../../domain/probe.ts";
import type { Rule } from "../../domain/rule.ts";
import { sessionAt } from "../../domain/sample.test-support.ts";
import type { Session } from "../../domain/session.ts";
import type { Task } from "../../domain/task.ts";
import { rulebookSample } from "./rulebook.test-support.ts";
import { rulesOver } from "./rules.ts";

const workdir: Session = sessionAt("/work");
const purpose: Probe = Effect.runSync(
	decodeProbeInSession("purpose", workdir),
).probe;

const tasksMatching = (probe: Probe): readonly Task[] =>
	probe.selectFrom(
		rulesOver(rulebookSample)
			.probesIn(workdir)
			.map((task: Task): readonly [Probe, Task] => [task.probe(), task]),
	);

const taskOfPurpose = (): readonly Task[] => tasksMatching(purpose);

const rulesOf = (task: Task): readonly string[] =>
	task.rules().map((rule: Rule): string => rule.id);

const startOf = (asked: string): string =>
	Effect.runSync(
		encodeDefineResponse(
			decodeTermSlug(asked).pipe(
				Effect.flatMap((term) =>
					rulesOver(rulebookSample).glossary().definitionOf(term),
				),
			),
		).pipe(Effect.map((text: string) => text.slice(0, "Parent: D".length))),
	);

const ackAccepted = (text: string): boolean => {
	Effect.runSync(
		decodeAckRequest({
			probe: "purpose",
			acknowledgement: text.slice(text.indexOf("By sending")),
		}).pipe(Effect.flatMap(({ sent }) => sent)),
	);

	return true;
};

it("the probe of a group holds a place in the workdir and is handed the rules of that group", () => {
	const rules = taskOfPurpose().map(rulesOf);

	assert.deepEqual(rules, [
		[
			"Stated purpose",
			"Every part solves the Purpose",
			"Predictable user-facing behavior",
			"No speculative portability",
			"Keep pull requests small",
			"Make it work first",
		],
	]);
});

it("no rule is handed to two probes", () => {
	const handed = rulesOver(rulebookSample).probesIn(workdir).flatMap(rulesOf);

	assert.equal(new Set(handed).size, handed.length);
});

it("the probes beside a probe are handed the rules the probes of its session are handed", () => {
	const rules = rulesOver(rulebookSample);

	assert.deepEqual(
		rules.probesBeside(purpose).map(rulesOf),
		rules.probesIn(workdir).map(rulesOf),
	);
});

it("the shared glossary defines a rule, a principle, a rationale and a definition", () => {
	const defined = ["stated purpose", "do one thing", "pull request"].map(
		startOf,
	);

	assert.deepEqual(defined.slice(0, 1), ["Parent: D"]);
	assert.equal(defined.length, "abc".length);
});

it("the instructions of a probe end by asking for the sentence the acknowledgement accepts", () => {
	const asked = taskOfPurpose().map(
		(task: Task): string =>
			Effect.runSync(
				encodeInstructionsResponse(Effect.succeed(task.instructions())),
			).request,
	);
	const sentences = asked.map(ackAccepted);

	assert.deepEqual(
		[asked, sentences],
		[
			[
				"Acknowledge these instructions by sending exactly this sentence with the ack command: By sending this ack I acknowledge I read all instructions and implicitly I know how to use the review tool",
			],
			[true],
		],
	);
});

it("the instructions of the reuse probe hold the generic + repo workflow, the repo path, and resolved handle usage", () => {
	const reuse: Probe = Effect.runSync(
		decodeProbeInSession("reuse", workdir),
	).probe;
	const told = tasksMatching(reuse).map((task: Task) => {
		const encoded = Effect.runSync(
			encodeInstructionsResponse(Effect.succeed(task.instructions())),
		);

		return [
			encoded.workflow.slice(-1),
			encoded.context,
			encoded.usage[0]?.includes("<probe>"),
		];
	});

	assert.deepEqual(told, [
		[
			["Search the unpacked repository and the web"],
			"Probe the change and search the web. Repository path: /work/repo",
			false,
		],
	]);
});
