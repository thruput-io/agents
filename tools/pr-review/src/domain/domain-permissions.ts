import { ProbePermission } from "../generated/domain/domain.g.ts";
import type { DirectoryPath } from "./directory-path.ts";

class DomainPermissions {
	private readonly items: readonly ProbePermission[];

	private constructor(items: readonly ProbePermission[]) {
		this.items = Object.freeze([...items]);
		Object.freeze(this);
	}

	static of(items: readonly ProbePermission[]): DomainPermissions {
		return new DomainPermissions(items);
	}

	all(): readonly ProbePermission[] {
		return this.items;
	}

	selectDir(probeDir: DirectoryPath, repoDir: DirectoryPath): DirectoryPath {
		if (this.items.includes(ProbePermission.enum["repo-read"])) {
			return repoDir;
		}
		return probeDir;
	}
}

export { DomainPermissions };
