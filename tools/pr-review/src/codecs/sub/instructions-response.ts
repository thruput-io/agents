import { Buffer } from "node:buffer";
import { Effect, Match } from "effect";
import type { z } from "zod";
import { AcknowledgementRequest } from "../../domain/acknowledgement-request.ts";
import { Context } from "../../domain/context.ts";
import { CreatedDir } from "../../domain/created-dir.ts";
import { type Defined, Glossary } from "../../domain/glossary.ts";
import { Instructions } from "../../domain/instructions.ts";
import { NoReview } from "../../domain/no-review.ts";
import { NotValid } from "../../domain/not-valid.ts";
import { Probe } from "../../domain/probe.ts";
import type { Rule } from "../../domain/rule.ts";
import { Rulebook } from "../../domain/rulebook.ts";
import { Session } from "../../domain/session.ts";
import { Task } from "../../domain/task.ts";
import { Usage } from "../../domain/usage.ts";
import { Workflow } from "../../domain/workflow.ts";
import type { UsageLine } from "../../generated/client/cli-io.g.ts";
import type {
	AcknowledgementRequestText,
	ProbeTask,
	WorkflowStep,
} from "../../generated/client/probes-file.g.ts";
import {
	Instructions200Response,
	InstructionsDefaultResponse,
} from "../../generated/client/review-tool-probe.g.ts";
import type { Group } from "../../generated/domain/rules.g.ts";

const PROBE = /^(?<name>[^\n]+)\n(?<directory>.+)$/su;

const invalid = (): NotValid => NotValid.create();

const encodeSessionPlace = (
	session: Session,
): Effect.Effect<string, NotValid> =>
	Effect.succeed(Session.directoryOf(session).path);

const decodeProbeInSession = (
	name: string,
	session: Session,
): Effect.Effect<
	{ readonly probe: Probe; readonly handle: string },
	NotValid
> =>
	encodeSessionPlace(session).pipe(
		Effect.map((directory: string) => {
			const handle = Buffer.from(`${name}\n${directory}`).toString("base64url");

			return { probe: Probe.of(handle), handle };
		}),
	);

const decodeSessionFromProbe = (
	probe: Probe,
): Effect.Effect<Session, NotValid> =>
	Effect.fromNullishOr(
		PROBE.exec(Buffer.from(probe.handle, "base64url").toString())?.groups,
	).pipe(
		Effect.mapError(invalid),
		Effect.flatMap(({ directory }: Record<string, string | undefined>) =>
			Effect.fromNullishOr(directory).pipe(Effect.mapError(invalid)),
		),
		Effect.map(
			(directory: string): Session => Session.in(CreatedDir.of(directory)),
		),
	);

const decodeGlossary = (entries: readonly Defined[]): Glossary =>
	Glossary.of(entries);

const decodeRulebook = (rules: readonly Rule[]): Rulebook => Rulebook.of(rules);

const decodeTask = (input: {
	readonly probe: Probe;
	readonly workflow: readonly WorkflowStep[];
	readonly context: ProbeTask;
	readonly usage: readonly UsageLine[];
	readonly request: AcknowledgementRequestText;
	readonly rulebook: Rulebook;
	readonly group: Group;
}): Task =>
	Task.of([
		input.probe,
		Instructions.of([
			Workflow.of(input.workflow),
			Context.of(input.context),
			Usage.of(input.usage),
			AcknowledgementRequest.of(input.request),
		]),
		input.rulebook,
		input.group,
	]);

const encodeInstructionsResponse = (
	result: Effect.Effect<Instructions, NotValid | NoReview>,
): Effect.Effect<
	z.infer<typeof Instructions200Response>,
	z.infer<typeof InstructionsDefaultResponse>
> =>
	result.pipe(
		Effect.map((instructions: Instructions) =>
			Instructions200Response.encode({
				workflow: [...instructions.workflow().steps],
				context: instructions.context().text,
				usage: [...instructions.usage().lines],
				request: instructions.request().text,
			}),
		),
		Effect.mapError((failure: NotValid | NoReview) =>
			InstructionsDefaultResponse.encode(
				Match.value(failure).pipe(
					Match.when(NotValid.is, () => ({
						failure: InstructionsDefaultResponse.shape.failure.enum.notValid,
					})),
					Match.when(NoReview.is, () => ({
						failure: InstructionsDefaultResponse.shape.failure.enum.noReview,
					})),
					Match.exhaustive,
				),
			),
		),
	);

export {
	decodeGlossary,
	decodeProbeInSession,
	decodeRulebook,
	decodeSessionFromProbe,
	decodeTask,
	encodeInstructionsResponse,
	encodeSessionPlace,
};
