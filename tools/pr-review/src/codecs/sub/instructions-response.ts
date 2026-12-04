import { Buffer } from "node:buffer";
import { Effect, Match } from "effect";
import type { z } from "zod";
import { acknowledgementRequestCodec } from "../../domain/acknowledgement-request.ts";
import { contextCodec } from "../../domain/context.ts";
import { createdDirCodec } from "../../domain/created-dir.ts";
import { type Defined, Glossary } from "../../domain/glossary.ts";
import { Instructions } from "../../domain/instructions.ts";
import { NoReview } from "../../domain/no-review.ts";
import { NotValid } from "../../domain/not-valid.ts";
import { type Probe, probeCodec } from "../../domain/probe.ts";
import type { Rule } from "../../domain/rule.ts";
import { Session } from "../../domain/session.ts";
import { Task } from "../../domain/task.ts";
import { usageCodec } from "../../domain/usage.ts";
import { workflowCodec } from "../../domain/workflow.ts";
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

const PROBE = /^(?<name>[^\n]+)\n(?<directory>.+)$/su;

const invalid = (): NotValid => NotValid.create();

const encodeSessionPlace = (
	session: Session,
): Effect.Effect<string, NotValid> =>
	createdDirCodec.encode(Session.directoryOf(session));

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

			return { probe: probeCodec.decode(handle), handle };
		}),
	);

const decodeSessionFromProbe = (
	probe: Probe,
): Effect.Effect<Session, NotValid> =>
	probeCodec.encode(probe).pipe(
		Effect.flatMap((handle: string) =>
			Effect.fromNullishOr(
				PROBE.exec(Buffer.from(handle, "base64url").toString())?.groups,
			).pipe(Effect.mapError(invalid)),
		),
		Effect.flatMap(({ directory }: Record<string, string | undefined>) =>
			Effect.fromNullishOr(directory).pipe(Effect.mapError(invalid)),
		),
		Effect.map(
			(directory: string): Session =>
				Session.in(createdDirCodec.decode(directory)),
		),
	);

const decodeGlossary = (entries: readonly Defined[]): Glossary =>
	Glossary.of(entries);

const decodeTask = (input: {
	readonly probe: Probe;
	readonly workflow: readonly WorkflowStep[];
	readonly context: ProbeTask;
	readonly usage: readonly UsageLine[];
	readonly request: AcknowledgementRequestText;
	readonly rules: readonly Rule[];
}): Task =>
	Task.of(
		input.probe,
		Instructions.of([
			workflowCodec.decode(input.workflow),
			contextCodec.decode(input.context),
			usageCodec.decode(input.usage),
			acknowledgementRequestCodec.decode(input.request),
		]),
		input.rules,
	);

const encodeInstructionsResponse = (
	result: Effect.Effect<Instructions, NotValid | NoReview>,
): Effect.Effect<
	z.infer<typeof Instructions200Response>,
	z.infer<typeof InstructionsDefaultResponse>
> =>
	result.pipe(
		Effect.flatMap((instructions: Instructions) =>
			Effect.all({
				workflow: workflowCodec.encode(instructions.workflow()),
				context: contextCodec.encode(instructions.context()),
				usage: usageCodec.encode(instructions.usage()),
				request: acknowledgementRequestCodec.encode(instructions.request()),
			}),
		),
		Effect.map((encoded) => Instructions200Response.encode(encoded)),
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
	decodeSessionFromProbe,
	decodeTask,
	encodeInstructionsResponse,
	encodeSessionPlace,
};
