import type { ProbeId, ProbesFile } from "../generated/domain/domain.g.ts";
import type { DirectoryPath } from "./directory-path.ts";
import { DomainModel } from "./domain-model.ts";
import { DomainPermissions } from "./domain-permissions.ts";
import { Instructions } from "./instructions.ts";

type LaunchTarget = readonly [ProbeId, DomainPermissions, DomainModel];

class ProbeCatalog {
	private readonly file: ProbesFile;

	private constructor(file: ProbesFile) {
		this.file = file;
		Object.freeze(this);
	}

	static from(file: ProbesFile): ProbeCatalog {
		return new ProbeCatalog(file);
	}

	maxTimeSeconds(): number {
		return this.file.maxTimeSeconds;
	}

	launchTargets(): readonly LaunchTarget[] {
		return this.file.probes.map(
			(entry): LaunchTarget => [
				entry.id,
				DomainPermissions.of(entry.permissions),
				DomainModel.from(entry.tier),
			],
		);
	}

	instructionsFor(
		probe: ProbeId,
		directory: DirectoryPath,
		usage: readonly string[],
	): Instructions {
		const entry = this.file.probes.find((item) => item.id === probe);
		if (entry === undefined) {
			return Instructions.of([
				[],
				this.file.acknowledgementRequest,
				[],
				this.file.acknowledgementRequest,
			]);
		}
		return Instructions.bound(
			[
				[...this.file.workflow, ...entry.workflow],
				entry.task,
				usage,
				this.file.acknowledgementRequest,
			],
			[entry.id, directory, entry.surface],
		);
	}
}

export { ProbeCatalog };
