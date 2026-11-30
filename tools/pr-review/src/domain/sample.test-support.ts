import { Effect } from "effect";
import { Acknowledgement } from "../domain/acknowledgement.ts";
import { AcknowledgementRequest } from "../domain/acknowledgement-request.ts";
import { Context } from "../domain/context.ts";
import { Definition } from "../domain/definition.ts";
import { Page } from "../domain/page.ts";
import { Probe } from "../domain/probe.ts";
import { Rule } from "../domain/rule.ts";
import { Session } from "../domain/session.ts";
import { TargetUrl } from "../domain/target-url.ts";
import { Usage } from "../domain/usage.ts";
import { Workflow } from "../domain/workflow.ts";
import { CreatedDir } from "./created-dir.ts";
import { Instructions } from "./instructions.ts";
import type { Task } from "./task.ts";
import { Term } from "./term.ts";
import { Workdir } from "./workdir.ts";

const instructionsSample = (): Instructions =>
	Instructions.of({
		workflow: Reflect.construct(Workflow, [{ steps: ["a step"] }]),
		context: Reflect.construct(Context, [{ task: "a task" }]),
		usage: Reflect.construct(Usage, [{ commands: ["a command"] }]),
		request: Reflect.construct(AcknowledgementRequest, [{ text: "a request" }]),
	});

const workdirSample = (): Workdir =>
	Reflect.construct(Workdir, [{ path: "/work" }]);

const createdSample = (): CreatedDir =>
	Reflect.construct(CreatedDir, [
		{ id: "00000000-0000-4000-8000-000000000000", path: "/work" },
	]);

const sessionSample = (): Session => Session.in(createdSample());

const ruleSample = (id: string): Rule => Reflect.construct(Rule, [{ id }]);

const probeSample = (token: string): Probe =>
	Reflect.construct(Probe, [{ token }]);

const pageSample = (): Page => Reflect.construct(Page, [{ text: "a page" }]);

const urlSample = (): TargetUrl =>
	Reflect.construct(TargetUrl, [{ address: "https://host.test/change" }]);

const acknowledgementSample = (): Acknowledgement =>
	Reflect.construct(Acknowledgement, [
		{
			sentence:
				"By sending this ack I acknowledge I read all instructions and implicitly I know how to use the review tool",
		},
	]);

const taskSample = (probe: Probe, rules: readonly Rule[]): Task => ({
	probe,
	instructions: instructionsSample(),
	detailed: instructionsSample(),
	rules,
	glossary: [
		[
			Effect.runSync(Term.of("Ledger")),
			Reflect.construct(Definition, [{ text: "a definition" }]),
		],
	],
});

export {
	acknowledgementSample,
	createdSample,
	instructionsSample,
	pageSample,
	probeSample,
	ruleSample,
	sessionSample,
	taskSample,
	urlSample,
	workdirSample,
};
