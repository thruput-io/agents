import assert from "node:assert/strict";
import { join } from "node:path";
import { test as it } from "node:test";
import { fileURLToPath } from "node:url";
import type { Rule } from "../../domain/rule.ts";
import type { Probes, Task } from "../../domain/task.ts";
import { probeIn } from "../../perimeters/probe-session.ts";
import { purposeRules } from "../../perimeters/rulebook.test-support.ts";
import { probesIn } from "../../perimeters/rulebook.ts";
import { sessionAt } from "../../perimeters/session.test-support.ts";
import { RuleCodec } from "../../perimeters/values.ts";
import { rulebookIn } from "./rule-files.ts";

const skill = fileURLToPath(
	new URL("../../../../../skills/pr-review", import.meta.url),
);
const session = sessionAt("/work");

const shipped = async (): Promise<Probes> =>
	probesIn(await rulebookIn(skill, ["a command"]))(session);

const rulesOf = (task: Task): readonly string[] =>
	task.rules.map((rule: Rule): string => RuleCodec.encode(rule));

it("the purpose probe is handed the rules of the purpose group from the shipped rule files", async () => {
	const tasks = await shipped();

	assert.deepEqual(
		tasks
			.filter((task: Task): boolean =>
				task.probe.isSameAs(probeIn(session, "purpose")),
			)
			.map(rulesOf),
		[purposeRules],
	);
});

it("every shipped probe is handed at least one rule and no rule is handed to two probes", async () => {
	const handed = (await shipped()).map(rulesOf);
	const all = handed.flat();

	assert.deepEqual(
		[
			handed.filter((rules: readonly string[]): boolean => rules.length === 0),
			new Set(all).size,
		],
		[[], all.length],
	);
});

it("a skill folder without the rule files is refused", async () => {
	await assert.rejects(rulebookIn(join(skill, "missing"), []), {
		code: "ENOENT",
	});
});
