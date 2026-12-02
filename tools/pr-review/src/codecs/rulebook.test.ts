import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import type { Probe } from "../domain/probe.ts";
import type { Rule } from "../domain/rule.ts";
import type { Session } from "../domain/session.ts";
import type { Task } from "../domain/task.ts";
import {
	AcknowledgementCodec,
	AcknowledgementRequestCodec,
	ContextCodec,
	DefinitionCodec,
	RuleCodec,
	UsageCodec,
	WorkflowCodec,
} from "./domain-codecs.ts";
import { ProbeSessionCodec } from "./probe-session.ts";
import { rulebookSample } from "./rulebook.test-support.ts";
import { RulebookCodec } from "./rulebook.ts";
import { sessionAt } from "./session.test-support.ts";
import { PlaceSessionCodec } from "./session.ts";
import { TermCodec } from "./term.ts";

const workdir: Session = sessionAt("/work");
const purpose: Probe = ProbeSessionCodec.decode({
	name: "purpose",
	place: PlaceSessionCodec.encode(workdir),
});

const tasksMatching = (probe: Probe): readonly Task[] =>
	probe.selectFrom(
		RulebookCodec.decode(rulebookSample)
			.probesIn(workdir)
			.map((task: Task): readonly [Probe, Task] => [task.probe(), task]),
	);

const taskOfPurpose = (): readonly Task[] => tasksMatching(purpose);

const rulesOf = (task: Task): readonly string[] =>
	task.rules().map((rule: Rule): string => RuleCodec.encode(rule));

const startOf = (task: Task, asked: string): string =>
	Effect.runSync(
		Effect.fromNullishOr(
			TermCodec.decode(asked).selectFrom(task.glossary())[0],
		).pipe(
			Effect.map((definition): string =>
				DefinitionCodec.encode(definition).slice(0, "State the".length),
			),
		),
	);

const startsIn = (task: Task): readonly string[] =>
	["stated purpose", "do one thing", "pull request"].map(
		(asked: string): string => startOf(task, asked),
	);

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
	const handed = RulebookCodec.decode(rulebookSample)
		.probesIn(workdir)
		.flatMap(rulesOf);

	assert.equal(new Set(handed).size, handed.length);
});

it("the probes beside a probe are handed the rules the probes of its session are handed", () => {
	const rules = RulebookCodec.decode(rulebookSample);

	assert.deepEqual(
		rules.probesBeside(purpose).map(rulesOf),
		rules.probesIn(workdir).map(rulesOf),
	);
});

it("the glossary of a probe defines a rule, a principle and a definition", () => {
	const defined = taskOfPurpose().flatMap(startsIn);

	assert.deepEqual(defined.slice(0, 1), ["State the"]);
	assert.equal(defined.length, "abc".length);
});

it("the instructions of a probe end by asking for the sentence the acknowledgement accepts", () => {
	const asked = taskOfPurpose().map((task: Task): string =>
		AcknowledgementRequestCodec.encode(task.instructions().request()),
	);
	const sentences = asked.map(
		(text: string): boolean =>
			AcknowledgementCodec.safeDecode(text.slice(text.indexOf("By sending")))
				.success,
	);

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

it("the instructions of the reuse probe hold the generic steps, the task of its kind and how each command is called", () => {
	const reuse: Probe = ProbeSessionCodec.decode({
		name: "reuse",
		place: PlaceSessionCodec.encode(workdir),
	});
	const told = tasksMatching(reuse).map((task: Task) => [
		WorkflowCodec.encode(task.instructions().workflow()).slice(-1),
		ContextCodec.encode(task.instructions().context()),
		UsageCodec.encode(task.instructions().usage()).slice(0, 1),
	]);

	assert.deepEqual(told, [
		[
			[
				"Judge the change against each rule the rules command answers, in order, and report each rule with report",
			],
			"Probe the change and search the web",
			["instructions <probe>: answers the instructions of the probe."],
		],
	]);
});
