import type { DomainModel } from "./domain-model.ts";
import type { DomainPermissions } from "./domain-permissions.ts";
import type { ModelMapping } from "./model-mapping.ts";
import type { PermissionMapping } from "./permission-mapping.ts";

type CommandParts = readonly [
	string,
	readonly string[],
	Readonly<Record<string, string>>,
];

class SpawnTemplate {
	private readonly executable: string;
	private readonly argumentsTemplate: readonly string[];
	private readonly environment: Readonly<Record<string, string>>;
	private readonly modelMapping: ModelMapping;
	private readonly permissionMapping: PermissionMapping;

	private constructor(
		[executable, argumentsTemplate, environment]: CommandParts,
		modelMapping: ModelMapping,
		permissionMapping: PermissionMapping,
	) {
		this.executable = executable;
		this.argumentsTemplate = Object.freeze([...argumentsTemplate]);
		this.environment = Object.freeze({ ...environment });
		this.modelMapping = modelMapping;
		this.permissionMapping = permissionMapping;
		Object.freeze(this);
	}

	static of(
		command: CommandParts,
		modelMapping: ModelMapping,
		permissionMapping: PermissionMapping,
	): SpawnTemplate {
		return new SpawnTemplate(command, modelMapping, permissionMapping);
	}

	bin(): string {
		return this.executable;
	}

	argsTemplate(): readonly string[] {
		return this.argumentsTemplate;
	}

	env(): Readonly<Record<string, string>> {
		return this.environment;
	}

	modelFor(model: DomainModel): string {
		return this.modelMapping.modelFor(model);
	}

	permissionsFor(permissions: DomainPermissions): readonly string[] {
		return this.permissionMapping.forAll(permissions);
	}
}

export { SpawnTemplate };
