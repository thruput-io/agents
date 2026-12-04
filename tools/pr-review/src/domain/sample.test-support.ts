import { Acknowledgement } from "./acknowledgement.ts";
import { AcknowledgementRequest } from "./acknowledgement-request.ts";
import { anchorCodec } from "./anchor.ts";
import { Clean } from "./clean.ts";
import { Context } from "./context.ts";
import { CreatedDir, createdDirCodec } from "./created-dir.ts";
import { type Definition, definitionCodec } from "./definition.ts";
import { descriptionCodec } from "./description.ts";
import { Glossary } from "./glossary.ts";
import { Instructions } from "./instructions.ts";
import { NotApplicable } from "./not-applicable.ts";
import { Page, pageCodec } from "./page.ts";
import { type Probe, probeCodec } from "./probe.ts";
import type { Rule } from "./rule.ts";
import { Session } from "./session.ts";
import { TargetUrl, targetUrlCodec } from "./target-url.ts";
import { Task } from "./task.ts";
import { Term } from "./term.ts";
import { Usage } from "./usage.ts";
import type { Verdict } from "./verdict.ts";
import { Violation } from "./violation.ts";
import { Workdir, workdirCodec } from "./workdir.ts";
import { Workflow } from "./workflow.ts";

const instructionsSample = (): Instructions =>
	Instructions.of([
		Workflow.create(),
		Context.create(),
		Usage.create(),
		AcknowledgementRequest.create(),
	]);

const workdirSample = (): Workdir => Workdir.create();
const workdirAt = (path: string): Workdir => workdirCodec.decode(path);
const createdSample = (): CreatedDir => CreatedDir.create();
const sessionSample = (): Session => Session.in(createdSample());
const sessionAt = (directory: string): Session =>
	Session.in(createdDirCodec.decode(directory));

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
	Violation.of(
		rule,
		anchorCodec.decode(anchor),
		descriptionCodec.decode(description),
	);
const cleanOf = (rule: string): Verdict => Clean.of(rule);
const notApplicableOf = (rule: string): Verdict => NotApplicable.of(rule);

const termSample = (slug: string): Term => Term.of(Symbol.for(slug));
const probeSample = (token: string): Probe => probeCodec.decode(token);
const pageSample = (): Page => Page.create();
const pageOf = (text: string): Page => pageCodec.decode(text);
const urlSample = (): TargetUrl => TargetUrl.create();
const urlAt = (address: string): TargetUrl => targetUrlCodec.decode(address);
const acknowledgementSample = (): Acknowledgement => Acknowledgement.create();
const definitionOf = (text: string): Definition => definitionCodec.decode(text);

const glossarySample = (): Glossary =>
	Glossary.of([[termSample("ledger"), definitionOf("a definition")]]);

const taskSample = (probe: Probe, rules: readonly Rule[]): Task =>
	Task.of(probe, instructionsSample(), rules);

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
