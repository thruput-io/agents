import { ProbePermission } from "../generated/domain/domain.g.ts";
import type { DomainPermissions } from "./domain-permissions.ts";

class PermissionMapping {
	private readonly reviewTool: readonly string[];
	private readonly repoRead: readonly string[];
	private readonly web: readonly string[];

	private constructor(
		reviewTool: readonly string[],
		repoRead: readonly string[],
		web: readonly string[],
	) {
		this.reviewTool = Object.freeze([...reviewTool]);
		this.repoRead = Object.freeze([...repoRead]);
		this.web = Object.freeze([...web]);
		Object.freeze(this);
	}

	static of(
		reviewTool: readonly string[],
		repoRead: readonly string[],
		web: readonly string[],
	): PermissionMapping {
		return new PermissionMapping(reviewTool, repoRead, web);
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
