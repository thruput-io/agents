import { Effect } from "effect";
import {
	decodeGlossary,
	decodeProbeInSession,
	decodeRulebook,
	decodeSessionFromProbe,
	decodeTask,
} from "../../codecs/sub/instructions-response.ts";
import type {
	Glossary,
	NotValid,
	Probe,
	Probes,
	Rulebook,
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

const taskFor =
	(
		loaded: ValidatedRulebook,
		rulebook: Rulebook,
		session: Session,
	): ((entry: ProbeEntry) => Effect.Effect<Task, NotValid>) =>
	(entry: ProbeEntry): Effect.Effect<Task, NotValid> =>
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
						rulebook,
						group: entry.group,
					}),
			),
		);

const probesFor = (
	loaded: ValidatedRulebook,
	rulebook: Rulebook,
	session: Session,
): Effect.Effect<Probes, NotValid> =>
	Effect.all(loaded.assigned.probes.map(taskFor(loaded, rulebook, session)));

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
	const rulebook: Rulebook = decodeRulebook(loaded.rules);
	const sharedGlossary: Glossary = builtGlossary(loaded);
	const probesIn = (session: Session): Probes =>
		Effect.runSync(
			probesFor(loaded, rulebook, session).pipe(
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
					Effect.flatMap((session: Session) =>
						probesFor(loaded, rulebook, session),
					),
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
