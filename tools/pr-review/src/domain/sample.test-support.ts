import { Acknowledgement } from "./acknowledgement.ts";
import { AcknowledgementRequest } from "./acknowledgement-request.ts";
import { Anchor } from "./anchor.ts";
import { Clean } from "./clean.ts";
import { Context } from "./context.ts";
import { CreatedDir } from "./created-dir.ts";
import { Definition } from "./definition.ts";
import { Description } from "./description.ts";
import { Glossary } from "./glossary.ts";
import { Instructions } from "./instructions.ts";
import { NotApplicable } from "./not-applicable.ts";
import { Page } from "./page.ts";
import { Probe } from "./probe.ts";
import type { Rule } from "./rule.ts";
import { Rulebook } from "./rulebook.ts";
import { Session } from "./session.ts";
import { TargetUrl } from "./target-url.ts";
import { Task } from "./task.ts";
import { Term } from "./term.ts";
import { Usage } from "./usage.ts";
import type { Verdict } from "./verdict.ts";
import { Violation } from "./violation.ts";
import { Workdir } from "./workdir.ts";
import { Workflow } from "./workflow.ts";

const instructionsSample = (): Instructions =>
	Instructions.of([
		Workflow.of(["a step"]),
		Context.of("a task"),
		Usage.of(["a command"]),
		AcknowledgementRequest.of("a request"),
	]);

const workdirSample = (): Workdir => Workdir.of("/work");
const workdirAt = (path: string): Workdir => Workdir.of(path);
const createdSample = (): CreatedDir => CreatedDir.of("/work/session");
const sessionSample = (): Session => Session.in(createdSample());
const sessionAt = (directory: string): Session =>
	Session.in(CreatedDir.of(directory));

const ruleSample = (id: string): Rule => ({
	id,
	body: `Body of ${id}.`,
	parent: "Do One Thing",
	marker: "MUST",
	group: "Purpose",
});

const verdictSample = (rule: Rule): Verdict => Clean.of(rule.id);
const violationOf = (
	rule: string,
	anchor: string,
	description: string,
): Verdict =>
	Violation.of(rule, Anchor.of(anchor), Description.of(description));
const cleanOf = (rule: string): Verdict => Clean.of(rule);
const notApplicableOf = (rule: string): Verdict => NotApplicable.of(rule);

const termSample = (slug: string): Term => Term.of(Symbol.for(slug));
const probeSample = (token: string): Probe => Probe.of(token);
const pageSample = (): Page => Page.of("a page");
const pageOf = (text: string): Page => Page.of(text);
const urlSample = (): TargetUrl => TargetUrl.of("https://host.test/change");
const urlAt = (address: string): TargetUrl => TargetUrl.of(address);
const acknowledgementSample = (): Acknowledgement => Acknowledgement.create();
const definitionOf = (text: string): Definition => Definition.of(text);

const glossarySample = (): Glossary =>
	Glossary.of([[termSample("ledger"), definitionOf("a definition")]]);

const taskSample = (probe: Probe, rules: readonly Rule[]): Task =>
	Task.of([
		probe,
		instructionsSample(),
		Rulebook.of(rules),
		rules[0]?.group ?? "Purpose",
	]);

export {
	acknowledgementSample,
	cleanOf,
	definitionOf,
	glossarySample,
	notApplicableOf,
	pageOf,
	pageSample,
	probeSample,
	ruleSample,
	sessionAt,
	sessionSample,
	taskSample,
	termSample,
	urlAt,
	urlSample,
	verdictSample,
	violationOf,
	workdirAt,
	workdirSample,
};
