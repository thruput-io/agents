import type { ProbePermission } from "../generated/domain/domain.g.ts";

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
}

export { DomainPermissions };
