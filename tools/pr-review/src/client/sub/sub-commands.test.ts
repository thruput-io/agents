import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import {
	decodeRulebook,
	decodeTask,
} from "../../codecs/sub/instructions-response.ts";
import {
	agent,
	emptyStore,
	host,
} from "../../controller/common/stand-in.test-support.ts";
import { BriefingController } from "../../controller/sub/briefing-controller.ts";
import { PagingController } from "../../controller/sub/paging-controller.ts";
import { ProgressController } from "../../controller/sub/progress-controller.ts";
import { Change } from "../../domain/change.ts";
import type { ReviewStore } from "../../domain/review-store.ts";
import type { Rules } from "../../domain/rules.ts";
import {
	glossarySample,
	pageOf,
	probeSample,
	ruleSample,
	sessionAt,
	urlAt,
} from "../../domain/sample.test-support.ts";
import type { Probes } from "../../domain/task.ts";
import { answerLine } from "../common/answer.ts";
import { type Commands, run } from "../common/runner.ts";
import { subTool } from "./sub-commands.ts";

const sentence =
	"By sending this ack I acknowledge I read all instructions and implicitly I know how to use the review tool";
const fourEmptyParts =
	'{"workflow":["a step"],"context":"a task","usage":["a command"],"request":"a request"}\n';

const probe = probeSample("probe-1");
const seededRules = [ruleSample("Stated purpose"), ruleSample("Delete unused")];
const task = decodeTask({
	probe,
	workflow: ["a step"],
	context: "a task",
	usage: ["a command"],
	request: "a request",
	rulebook: decodeRulebook(seededRules),
	group: "Purpose",
});
const rules: Rules = {
	probesIn: (): Probes => [task],
	probesBeside: (): Probes => [task],
	glossary: glossarySample,
};

const seededStore = (): ReviewStore => {
	const store = emptyStore();
	const session = sessionAt("/work");
	const change = Change.of(urlAt("https://host.test/change"), session, [
		pageOf("a page"),
	]);

	Effect.runSync(store.save(session, change.review(rules)));

	return store;
};

const tool = (): Commands => {
	const store = seededStore();

	return subTool(
		BriefingController.over(store, rules.glossary()),
		PagingController.over(store),
		ProgressController.over(host, store, agent),
	);
};

const answerTo = (commands: Commands, line: readonly string[]): string =>
	Effect.runSync(run(commands, line)).line;

it("instructions answers the four parts of the instructions", () => {
	assert.equal(answerTo(tool(), ["instructions", "probe-1"]), fourEmptyParts);
});

it("rules before an acknowledgement is refused", () => {
	assert.deepEqual(Effect.runSync(run(tool(), ["rules", "probe-1"])), {
		line: answerLine({ failure: "notAcknowledged" }),
		exitCode: 1,
	});
});

it("ack with the sentence answers every rule as left", () => {
	assert.deepEqual(Effect.runSync(run(tool(), ["ack", "probe-1", sentence])), {
		line: '{"remaining":["Stated purpose","Delete unused"]}\n',
		exitCode: 0,
	});
});

it("ack with other text answers the detailed instructions", () => {
	assert.deepEqual(
		Effect.runSync(run(tool(), ["ack", "probe-1", "I read it"])),
		{
			line: fourEmptyParts,
			exitCode: 1,
		},
	);
});

const expectedRules = answerLine({ rules: seededRules });

it("an acknowledged sub agent reads its rules, pages and definitions", () => {
	const commands: Commands = tool();

	assert.deepEqual(
		[
			answerTo(commands, ["ack", "probe-1", sentence]),
			answerTo(commands, ["rules", "probe-1"]),
			answerTo(commands, ["next", "probe-1"]),
			answerTo(commands, ["next", "probe-1"]),
			answerTo(commands, ["prev", "probe-1"]),
			answerTo(commands, ["define", "probe-1", "'Ledger'"]),
			answerTo(commands, ["define", "probe-1", "Nothing"]),
		],
		[
			'{"remaining":["Stated purpose","Delete unused"]}\n',
			expectedRules,
			'{"page":1,"total":1,"content":"a page"}\n',
			'{"failure":"noPage"}\n',
			'{"page":1,"total":1,"content":"a page"}\n',
			'"a definition"\n',
			'{"failure":"notDefined"}\n',
		],
	);
});

const violationReport =
	'{"probe":"probe-1","rule":"Stated purpose","anchor":"a.ts:1","description":"Missing purpose"}';
const cleanOther =
	'{"probe":"probe-1","rule":"Another rule","verdict":"clean"}';
const notApplicableUnused =
	'{"probe":"probe-1","rule":"Delete unused","verdict":"N/A"}';

it("reporting each rule leaves nothing, and another rule is refused", () => {
	const commands: Commands = tool();

	assert.deepEqual(
		[
			answerTo(commands, ["ack", "probe-1", sentence]),
			answerTo(commands, ["report", violationReport]),
			answerTo(commands, ["report", cleanOther]),
			answerTo(commands, ["report", notApplicableUnused]),
		],
		[
			'{"remaining":["Stated purpose","Delete unused"]}\n',
			'{"remaining":["Delete unused"]}\n',
			'{"failure":"notAssigned"}\n',
			'{"remaining":[]}\n',
		],
	);
});

it("a command without its probe is answered as not valid", () => {
	assert.deepEqual(Effect.runSync(run(tool(), ["rules"])), {
		line: '{"failure":"notValid"}\n',
		exitCode: 1,
	});
});

it("-h names every command", () => {
	const { line } = Effect.runSync(run(tool(), ["-h"]));

	assert.deepEqual(
		["instructions", "ack", "rules", "define", "next", "prev", "report"].map(
			(name: string): boolean => line.includes(`"${name}":`),
		),
		[true, true, true, true, true, true, true],
	);
});
