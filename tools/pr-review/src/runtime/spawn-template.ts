import type { DomainModel } from "../domain/domain-model.ts";
import type { DomainPermissions } from "../domain/domain-permissions.ts";
import { ProbePermission } from "../generated/domain/domain.g.ts";

interface SpawnModels {
	readonly fast: string;
	readonly reasoning: string;
}

interface SpawnPermissions {
	readonly "review-tool": readonly string[];
	readonly "repo-read": readonly string[];
	readonly web: readonly string[];
}

interface SpawnInput {
	readonly template: readonly string[];
	readonly models: SpawnModels;
	readonly permissions: SpawnPermissions;
	readonly env?: Readonly<Record<string, string>>;
}

class SpawnTemplate {
	private readonly binary: string;
	private readonly templateArgs: readonly string[];
	private readonly envVars: Readonly<Record<string, string>>;
	private readonly models: SpawnModels;
	private readonly permissions: SpawnPermissions;

	private constructor(
		[binary, templateArgs, envVars]: readonly [
			string,
			readonly string[],
			Readonly<Record<string, string>>,
		],
		models: SpawnModels,
		permissions: SpawnPermissions,
	) {
		this.binary = binary;
		this.templateArgs = Object.freeze([...templateArgs]);
		this.envVars = Object.freeze({ ...envVars });
		this.models = Object.freeze({ ...models });
		this.permissions = Object.freeze({
			"review-tool": Object.freeze([...permissions["review-tool"]]),
			"repo-read": Object.freeze([...permissions["repo-read"]]),
			web: Object.freeze([...permissions.web]),
		});
		Object.freeze(this);
	}

	static from(spec: SpawnInput): SpawnTemplate {
		const [bin, ...args] = spec.template;
		let binary = "";
		if (bin !== undefined) {
			binary = bin;
		}
		let envVars: Readonly<Record<string, string>> = {};
		if (spec.env !== undefined) {
			envVars = spec.env;
		}
		return new SpawnTemplate(
			[binary, args, envVars],
			spec.models,
			spec.permissions,
		);
	}

	bin(): string {
		return this.binary;
	}

	argsTemplate(): readonly string[] {
		return this.templateArgs;
	}

	env(): Readonly<Record<string, string>> {
		return this.envVars;
	}

	modelFor(model: DomainModel): string {
		return model.choose({
			fast: () => this.models.fast,
			reasoning: () => this.models.reasoning,
		});
	}

	permissionsFor(requested: DomainPermissions): readonly string[] {
		return requested.all().flatMap((permission: ProbePermission) => {
			if (permission === ProbePermission.enum["repo-read"]) {
				return this.permissions["repo-read"];
			}
			if (permission === ProbePermission.enum.web) {
				return this.permissions.web;
			}
			return this.permissions["review-tool"];
		});
	}
}

export type { SpawnInput };
export { SpawnTemplate };
