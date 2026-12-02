import { Acknowledgement } from "./acknowledgement.ts";
import { AcknowledgementRequest } from "./acknowledgement-request.ts";
import { Context } from "./context.ts";
import { CreatedDir } from "./created-dir.ts";
import { Definition } from "./definition.ts";
import { Instructions } from "./instructions.ts";
import { Page } from "./page.ts";
import { Probe } from "./probe.ts";
import { Rule } from "./rule.ts";
import { Session } from "./session.ts";
import { TargetUrl } from "./target-url.ts";
import { Task } from "./task.ts";
import { Term } from "./term.ts";
import { Usage } from "./usage.ts";
import { Workdir } from "./workdir.ts";
import { Workflow } from "./workflow.ts";

const instructionsSample = (): Instructions =>
	Instructions.of(
		Workflow.of({ steps: ["a step"] }),
		Context.of({ task: "a task" }),
		Usage.of({ commands: ["a command"] }),
	).asking(AcknowledgementRequest.of({ text: "a request" }));

const workdirSample = (): Workdir => Workdir.of({ path: "/work" });

const createdSample = (): CreatedDir =>
	CreatedDir.of({
		id: "00000000-0000-4000-8000-000000000000",
		path: "/work",
	});

const sessionSample = (): Session => Session.in(createdSample());

const ruleSample = (id: string): Rule => Rule.of({ id });

const termSample = (slug: string): Term => Term.of({ slug });

const probeSample = (token: string): Probe => Probe.of({ token });

const pageSample = (): Page => Page.of({ text: "a page" });

const urlSample = (): TargetUrl =>
	TargetUrl.of({ address: "https://host.test/change" });

const acknowledgementSample = (): Acknowledgement =>
	Acknowledgement.of({
		sentence:
			"By sending this ack I acknowledge I read all instructions and implicitly I know how to use the review tool",
	});

const taskSample = (probe: Probe, rules: readonly Rule[]): Task =>
	Task.of(probe, instructionsSample(), rules).withGlossary([
		[termSample("ledger"), Definition.of({ text: "a definition" })],
	]);

export {
	acknowledgementSample,
	instructionsSample,
	pageSample,
	probeSample,
	ruleSample,
	sessionSample,
	taskSample,
	termSample,
	urlSample,
	workdirSample,
};
