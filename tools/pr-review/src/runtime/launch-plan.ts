import type { ChildProcess } from "node:child_process";
import { Effect } from "effect";
import type { DirectoryPath } from "../domain/directory-path.ts";
import type { DomainModel } from "../domain/domain-model.ts";
import type { DomainPermissions } from "../domain/domain-permissions.ts";
import type { ProbeId } from "../generated/domain/domain.g.ts";
import type { LaunchSession } from "./launch-session.ts";
import { PlanDocument } from "./plan-document.ts";
import type { SpawnTemplate } from "./spawn-template.ts";

interface LaunchPlanner {
	readonly plan: (
		probe: ProbeId,
		permissions: DomainPermissions,
		model: DomainModel,
	) => Effect.Effect<LaunchPlan, Error>;
}

class LaunchPlan {
	private readonly doc: PlanDocument;

	private constructor(doc: PlanDocument) {
		this.doc = doc;
		Object.freeze(this);
	}

	static planner(
		session: LaunchSession,
		template: SpawnTemplate,
	): LaunchPlanner {
		const expander = session.commandsFor(template);
		return Object.freeze({
			plan: (
				probe: ProbeId,
				permissions: DomainPermissions,
				model: DomainModel,
			): Effect.Effect<LaunchPlan, Error> =>
				expander
					.expand(probe, permissions, model)
					.pipe(
						Effect.map(
							(command) =>
								new LaunchPlan(
									PlanDocument.of(command, session.prompt()).at(
										session.childDir(probe),
										session.workDir(probe, permissions),
									),
								),
						),
					),
		});
	}

	static read(planFile: DirectoryPath): Effect.Effect<LaunchPlan, Error> {
		return PlanDocument.read(planFile).pipe(
			Effect.map((doc) => new LaunchPlan(doc)),
		);
	}

	pidFile(): DirectoryPath {
		return this.doc.pidFile();
	}

	errFile(): DirectoryPath {
		return this.doc.errFile();
	}

	stage(): Effect.Effect<DirectoryPath, Error> {
		return this.doc.stage();
	}

	spawnDetached(): Effect.Effect<ChildProcess, Error> {
		return this.doc.spawn();
	}
}

Object.freeze(LaunchPlan);

export type { LaunchPlanner };
export { LaunchPlan };
