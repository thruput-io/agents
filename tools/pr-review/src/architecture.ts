import { readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { projectFiles, type Violation } from "archunit";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TSCONFIG_PATH = resolve(ROOT, "tsconfig.json");
const globOf = (first: string, ...rest: readonly string[]): string => {
	if (rest.length === 0) {
		return first;
	}
	return `{${[first, ...rest].join(",")}}`;
};

const PRODUCTION_LAYERS = {
	domain: {
		source: "src/domain/**",
		entry: "src/domain/index.ts",
		generated: "src/generated/domain/**",
	},
	controller: {
		all: "src/controller/**",
		common: "src/controller/common/**",
		main: "src/controller/main/**",
		sub: "src/controller/sub/**",
	},
	codecs: {
		all: "src/codecs/**",
		main: "src/codecs/main/**",
		sub: "src/codecs/sub/**",
		persistence: "src/codecs/persistence/**",
		adapters: "src/codecs/adapters/**",
		tests: ["src/codecs/*.test.ts", "src/codecs/*.test-support.ts"],
	},
	client: {
		all: "src/client/**",
		common: "src/client/common/**",
		main: "src/client/main/**",
		sub: "src/client/sub/**",
		generated: "src/generated/client/**",
		parsing: "src/client/common/parsing.ts",
	},
	adapters: {
		all: "src/adapters/**",
		hosts: "src/adapters/hosts*.ts",
		github: "src/adapters/github/**",
		azure: "src/adapters/azure/**",
		git: "src/adapters/git/**",
		notYetImplemented: "src/adapters/not-yet-implemented/**",
		generated: "src/generated/adapters/**",
		generatedGithub: "src/generated/adapters/github/**",
		generatedAzure: "src/generated/adapters/azure/**",
	},
	persistence: {
		all: "src/persistence/**",
		disk: "src/persistence/disk/**",
		memory: "src/persistence/memory/**",
		generated: "src/generated/persistence/**",
	},
} as const;

const ACTORS = {
	main: {
		client: PRODUCTION_LAYERS.client.main,
		entryPoint: "src/client/main/review-tool.ts",
		controller: PRODUCTION_LAYERS.controller.main,
		codecs: PRODUCTION_LAYERS.codecs.main,
		contract: "src/generated/client/review-tool.g.ts",
	},
	sub: {
		client: PRODUCTION_LAYERS.client.sub,
		entryPoint: "src/client/sub/review-tool-probe.ts",
		controller: PRODUCTION_LAYERS.controller.sub,
		codecs: PRODUCTION_LAYERS.codecs.sub,
		contract: "src/generated/client/review-tool-probe.g.ts",
	},
} as const;

const COMPOSITION_ROOTS = globOf(ACTORS.main.entryPoint, ACTORS.sub.entryPoint);
const ISOLATED_WORLDS = {
	mockServer: "mock-server/**",
	integrationTest: "integration-test/**",
} as const;
const GUARDRAILS = [
	"src/architecture.ts",
	"src/architecture.test.ts",
	"src/architecture-separation.test.ts",
	"src/architecture-codecs.test.ts",
] as const;

const ALLOWED_PERSISTENCE_CODECS = [
	"session-place.ts",
	"stored-ledger.ts",
	"stored-review.ts",
] as const;

const ALLOWED_ADAPTER_CODECS = ["git-address.ts"] as const;

const SRC_LAYOUT = globOf(
	PRODUCTION_LAYERS.domain.source,
	PRODUCTION_LAYERS.domain.generated,
	PRODUCTION_LAYERS.controller.common,
	PRODUCTION_LAYERS.controller.main,
	PRODUCTION_LAYERS.controller.sub,
	PRODUCTION_LAYERS.codecs.main,
	PRODUCTION_LAYERS.codecs.sub,
	PRODUCTION_LAYERS.codecs.persistence,
	PRODUCTION_LAYERS.codecs.adapters,
	...PRODUCTION_LAYERS.codecs.tests,
	PRODUCTION_LAYERS.client.common,
	PRODUCTION_LAYERS.client.main,
	PRODUCTION_LAYERS.client.sub,
	PRODUCTION_LAYERS.client.generated,
	PRODUCTION_LAYERS.adapters.hosts,
	PRODUCTION_LAYERS.adapters.github,
	PRODUCTION_LAYERS.adapters.azure,
	PRODUCTION_LAYERS.adapters.git,
	PRODUCTION_LAYERS.adapters.notYetImplemented,
	PRODUCTION_LAYERS.adapters.generated,
	PRODUCTION_LAYERS.persistence.disk,
	PRODUCTION_LAYERS.persistence.memory,
	PRODUCTION_LAYERS.persistence.generated,
	...GUARDRAILS,
);

const DOMAIN = [
	PRODUCTION_LAYERS.domain.source,
	PRODUCTION_LAYERS.domain.generated,
] as const;

const dependsOnlyOn = (source: string, allowed: string): Promise<Violation[]> =>
	projectFiles(TSCONFIG_PATH)
		.inPath(source)
		.shouldNot()
		.dependOnFiles()
		.inPath("**", { except: { inPath: allowed } })
		.check({ allowEmptyTests: true });

const neverDependsOn = (
	source: string,
	forbidden: string,
): Promise<Violation[]> =>
	projectFiles(TSCONFIG_PATH)
		.inPath(source)
		.shouldNot()
		.dependOnFiles()
		.inPath(forbidden)
		.check({ allowEmptyTests: true });

const othersNeverDependOn = (folderGlob: string): Promise<Violation[]> =>
	projectFiles(TSCONFIG_PATH)
		.inPath("**", { except: { inPath: folderGlob } })
		.shouldNot()
		.dependOnFiles()
		.inPath(folderGlob)
		.check({ allowEmptyTests: true });

interface OpenApiPaths {
	readonly paths: Readonly<
		Record<string, Readonly<Record<string, { readonly operationId?: string }>>>
	>;
}

const expectedCommandCodecs = (document: OpenApiPaths): readonly string[] =>
	Object.values(document.paths)
		.flatMap((methods) => Object.values(methods))
		.flatMap(({ operationId }): readonly string[] => {
			if (operationId === undefined) {
				return [];
			}
			return [`${operationId}-request.ts`, `${operationId}-response.ts`];
		})
		.sort();
const actualCodecFiles = (relativeDir: string): readonly string[] =>
	readdirSync(resolve(ROOT, relativeDir))
		.filter((name) => name.endsWith(".ts") && !name.includes(".test"))
		.sort();

export {
	ACTORS,
	ALLOWED_ADAPTER_CODECS,
	ALLOWED_PERSISTENCE_CODECS,
	actualCodecFiles,
	COMPOSITION_ROOTS,
	DOMAIN,
	dependsOnlyOn,
	expectedCommandCodecs,
	globOf,
	ISOLATED_WORLDS,
	neverDependsOn,
	othersNeverDependOn,
	PRODUCTION_LAYERS,
	SRC_LAYOUT,
	TSCONFIG_PATH,
};
