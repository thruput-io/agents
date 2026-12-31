import assert from "node:assert/strict";
import { test as it } from "node:test";
import { projectFiles } from "archunit";
import {
	ACTORS,
	COMPOSITION_ROOTS,
	DOMAIN,
	dependsOnlyOn,
	globOf,
	ISOLATED_WORLDS,
	PRODUCTION_LAYERS as LAYERS,
	SRC_LAYOUT,
	TSCONFIG_PATH,
} from "./architecture.ts";

const UNKNOWN_TYPE =
	/(?:[:<,|&(=]|=>|\bas|\bextends|\bkeyof)\s*unknown\b(?!-)/u;

const ALL_SOURCE_FILES = globOf(
	"src/**",
	"scripts/**",
	ISOLATED_WORLDS.integrationTest,
	ISOLATED_WORLDS.mockServer,
);

const ADAPTER_CODECS = [LAYERS.codecs.adapters, LAYERS.domain.source] as const;

it("every file in src lives in a declared production layer or guardrail", async () => {
	const violations = await projectFiles(TSCONFIG_PATH)
		.inPath("src/**", { except: { inPath: SRC_LAYOUT } })
		.should()
		.adhereTo(
			(): boolean => false,
			"The file is outside the declared src layout",
		)
		.check({ allowEmptyTests: true });

	assert.deepEqual(violations, []);
});

it("src has no circular dependencies", async () => {
	const violations = await projectFiles(TSCONFIG_PATH)
		.inFolder("src/**")
		.should()
		.haveNoCycles()
		.check();

	assert.deepEqual(violations, []);
});

it("no file uses the type unknown", async () => {
	const violations = await projectFiles(TSCONFIG_PATH)
		.inPath(ALL_SOURCE_FILES, {
			except: {
				inPath: globOf(
					LAYERS.adapters.generated,
					ISOLATED_WORLDS.mockServerGenerated,
				),
			},
		})
		.should()
		.adhereTo(
			(file: { readonly content: string }): boolean =>
				!UNKNOWN_TYPE.test(file.content),
			"The type unknown is not allowed: use a contract or a domain type",
		)
		.check();

	assert.deepEqual(violations, []);
});

it("the domain depends only on the domain and its generated mirror", async () => {
	const allowed = globOf(...DOMAIN);
	assert.deepEqual(await dependsOnlyOn(LAYERS.domain.source, allowed), []);
});

it("the generated domain depends only on itself", async () => {
	const { generated } = LAYERS.domain;
	assert.deepEqual(await dependsOnlyOn(generated, generated), []);
});

it("the generated client contracts depend only on themselves", async () => {
	const { generated } = LAYERS.client;
	assert.deepEqual(await dependsOnlyOn(generated, generated), []);
});

it("the generated adapters depend only on themselves", async () => {
	const { generated } = LAYERS.adapters;
	assert.deepEqual(await dependsOnlyOn(generated, generated), []);
});

it("the controller depends only on the controller and the domain", async () => {
	const allowed = globOf(LAYERS.controller.all, ...DOMAIN);
	assert.deepEqual(await dependsOnlyOn(LAYERS.controller.all, allowed), []);
});

it("the codecs depend only on the codecs, shared adapters, the domain, schemas and generated boundary contracts", async () => {
	const allowed = globOf(
		LAYERS.codecs.all,
		LAYERS.adapters.shared,
		...DOMAIN,
		"schemas/**",
		LAYERS.client.generated,
		LAYERS.adapters.generated,
	);
	assert.deepEqual(await dependsOnlyOn(LAYERS.codecs.all, allowed), []);
});

it("the client depends only on itself, its generated contracts, its OpenAPI schemas, the controller, client codecs and the domain", async () => {
	const allowed = globOf(
		LAYERS.client.all,
		LAYERS.client.generated,
		ACTORS.main.schema,
		ACTORS.sub.schema,
		LAYERS.controller.all,
		LAYERS.codecs.main,
		LAYERS.codecs.sub,
		...DOMAIN,
	);
	const violations = await projectFiles(TSCONFIG_PATH)
		.inPath(LAYERS.client.all, { except: { inPath: COMPOSITION_ROOTS } })
		.shouldNot()
		.dependOnFiles()
		.inPath("**", { except: { inPath: allowed } })
		.check();

	assert.deepEqual(violations, []);
});

it("composition roots depend only on client, controller, delegating hosts, persistence, runtime and domain", async () => {
	const allowed = globOf(
		LAYERS.client.all,
		LAYERS.controller.all,
		LAYERS.adapters.hosts,
		LAYERS.persistence.all,
		LAYERS.runtime.all,
		LAYERS.domain.entry,
	);
	assert.deepEqual(await dependsOnlyOn(COMPOSITION_ROOTS, allowed), []);
});

it("the delegating host depends only on itself, shared adapters, implementing hosts, adapter codecs and the domain", async () => {
	const allowed = globOf(
		LAYERS.adapters.hosts,
		LAYERS.adapters.shared,
		LAYERS.adapters.github,
		LAYERS.adapters.azure,
		LAYERS.adapters.git,
		...ADAPTER_CODECS,
	);
	assert.deepEqual(await dependsOnlyOn(LAYERS.adapters.hosts, allowed), []);
});

it("shared adapters depend only on themselves, templates and the domain", async () => {
	const allowed = globOf(
		LAYERS.adapters.shared,
		"templates/**",
		LAYERS.domain.source,
	);
	assert.deepEqual(await dependsOnlyOn(LAYERS.adapters.shared, allowed), []);
});

it("the github adapter depends only on itself, shared adapters, its generated client and adapter codecs", async () => {
	const allowed = globOf(
		LAYERS.adapters.github,
		LAYERS.adapters.shared,
		LAYERS.adapters.generatedGithub,
		...ADAPTER_CODECS,
	);
	assert.deepEqual(await dependsOnlyOn(LAYERS.adapters.github, allowed), []);
});

it("the azure adapter depends only on itself, shared adapters, its generated client and adapter codecs", async () => {
	const allowed = globOf(
		LAYERS.adapters.azure,
		LAYERS.adapters.shared,
		LAYERS.adapters.generatedAzure,
		...ADAPTER_CODECS,
	);
	assert.deepEqual(await dependsOnlyOn(LAYERS.adapters.azure, allowed), []);
});

it("the git adapter depends only on itself, shared adapters and adapter codecs", async () => {
	const allowed = globOf(
		LAYERS.adapters.git,
		LAYERS.adapters.shared,
		...ADAPTER_CODECS,
	);
	assert.deepEqual(await dependsOnlyOn(LAYERS.adapters.git, allowed), []);
});

it("persistence depends only on itself, schemas and the domain", async () => {
	const allowed = globOf(LAYERS.persistence.all, "schemas/**", ...DOMAIN);
	assert.deepEqual(await dependsOnlyOn(LAYERS.persistence.all, allowed), []);
});

it("runtime depends only on itself and the domain", async () => {
	const allowed = globOf(LAYERS.runtime.all, ...DOMAIN);
	assert.deepEqual(await dependsOnlyOn(LAYERS.runtime.all, allowed), []);
});
