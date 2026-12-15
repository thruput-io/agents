import { ProbePermission } from "../generated/domain/domain.g.ts";
import type { DomainPermissions } from "./domain-permissions.ts";

interface PermissionEntries {
	readonly reviewTool: readonly string[];
	readonly repoRead: readonly string[];
	readonly web: readonly string[];
}

class PermissionMapping {
	private readonly reviewTool: readonly string[];
	private readonly repoRead: readonly string[];
	private readonly web: readonly string[];

	private constructor(entries: PermissionEntries) {
		this.reviewTool = Object.freeze([...entries.reviewTool]);
		this.repoRead = Object.freeze([...entries.repoRead]);
		this.web = Object.freeze([...entries.web]);
		Object.freeze(this);
	}

	static of(entries: PermissionEntries): PermissionMapping {
		return new PermissionMapping(entries);
	}

	private forOne(permission: ProbePermission): readonly string[] {
		if (permission === ProbePermission.enum["repo-read"]) {
			return this.repoRead;
		}
		if (permission === ProbePermission.enum.web) {
			return this.web;
		}
		return this.reviewTool;
	}

	forAll(permissions: DomainPermissions): readonly string[] {
		return permissions
			.all()
			.flatMap((permission: ProbePermission) => this.forOne(permission));
	}
}

export { PermissionMapping };
