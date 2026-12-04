import { Effect } from "effect";
import {
	decodeGlossary,
	decodeProbeInSession,
	decodeSessionFromProbe,
	decodeTask,
} from "../../codecs/sub/instructions-response.ts";
import type {
	Glossary,
	NotValid,
	Probe,
	Probes,
	Rule,
	Rules,
	Session,
	Task,
} from "../../domain/index.ts";
import type { ProbeEntry } from "../../generated/client/probes-file.g.ts";
import {
	contextFor,
	glossaryOf,
	usageFor,
	type ValidatedRulebook,
} from "./rule-files.ts";

const rulesInGroup = (
	loaded: ValidatedRulebook,
	group: ProbeEntry["group"],
): readonly Rule[] => loaded.rules.filter((rule: Rule) => rule.group === group);

const taskFor = (
	loaded: ValidatedRulebook,
	session: Session,
	entry: ProbeEntry,
): Effect.Effect<Task, NotValid> =>
	Effect.all({
		created: decodeProbeInSession(entry.name, session),
		context: contextFor(entry, session),
	}).pipe(
		Effect.map(
			({ created, context }): Task =>
				decodeTask({
					probe: created.probe,
					workflow: [...loaded.assigned.workflow, ...entry.workflow],
					context,
					usage: usageFor(loaded.usage, created.handle),
					request: loaded.assigned.acknowledgementRequest,
					rules: rulesInGroup(loaded, entry.group),
				}),
		),
	);

const probesFor = (
	loaded: ValidatedRulebook,
	session: Session,
): Effect.Effect<Probes, NotValid> =>
	Effect.all(
		loaded.assigned.probes.map((entry: ProbeEntry) =>
			taskFor(loaded, session, entry),
		),
	);

const builtGlossary = (loaded: ValidatedRulebook): Glossary =>
	Effect.runSync(
		glossaryOf(loaded).pipe(
			Effect.match({
				onSuccess: decodeGlossary,
				onFailure: (): Glossary => decodeGlossary([]),
			}),
		),
	);

const rulesOver = (loaded: ValidatedRulebook): Rules => {
	const sharedGlossary: Glossary = builtGlossary(loaded);
	const probesIn = (session: Session): Probes =>
		Effect.runSync(
			probesFor(loaded, session).pipe(
				Effect.match({
					onSuccess: (probes: Probes): Probes => probes,
					onFailure: (): Probes => [],
				}),
			),
		);

	return {
		probesIn,
		probesBeside: (probe: Probe): Probes =>
			Effect.runSync(
				decodeSessionFromProbe(probe).pipe(
					Effect.flatMap((session: Session) => probesFor(loaded, session)),
					Effect.match({
						onSuccess: (probes: Probes): Probes => probes,
						onFailure: (): Probes => [],
					}),
				),
			),
		glossary: (): Glossary => sharedGlossary,
	};
};

export { rulesOver };
