import assert from "node:assert/strict";
import { test as it } from "node:test";
import { projectFiles } from "archunit";
import {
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
		.inPath(ALL_SOURCE_FILES)
		.should()
		.adhereTo(
			(file: { readonly content: string }): boolean =>
				!UNKNOWN_TYPE.test(file.content),
			"The type unknown is not allowed: use a contract or a domain type",
		)
		.check({ allowEmptyTests: true });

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

it("the controller depends only on the controller and the domain", async () => {
	const allowed = globOf(LAYERS.controller.all, ...DOMAIN);
	assert.deepEqual(await dependsOnlyOn(LAYERS.controller.all, allowed), []);
});

it("the codecs depend only on the codecs, the domain, schemas and generated boundary contracts", async () => {
	const allowed = globOf(
		LAYERS.codecs.all,
		...DOMAIN,
		"schemas/**",
		LAYERS.client.generated,
		LAYERS.persistence.generated,
	);
	assert.deepEqual(await dependsOnlyOn(LAYERS.codecs.all, allowed), []);
});

it("the client depends only on itself, its generated contracts, the controller, client codecs and the domain", async () => {
	const allowed = globOf(
		LAYERS.client.all,
		LAYERS.client.generated,
		LAYERS.controller.all,
		LAYERS.codecs.main,
		LAYERS.codecs.sub,
		...DOMAIN,
	);
	const violations = await projectFiles(TSCONFIG_PATH)
		.inPath(LAYERS.client.all, { except: { inPath: COMPOSITION_ROOTS } })
		.shouldNot()
		.dependOnFiles()
		.inPath("src/**", { except: { inPath: allowed } })
		.check({ allowEmptyTests: true });

	assert.deepEqual(violations, []);
});

it("the delegating host depends only on itself, implementing hosts, adapter codecs and the domain", async () => {
	const allowed = globOf(
		LAYERS.adapters.hosts,
		LAYERS.adapters.github,
		LAYERS.adapters.azure,
		LAYERS.adapters.git,
		LAYERS.adapters.notYetImplemented,
		...ADAPTER_CODECS,
	);
	assert.deepEqual(await dependsOnlyOn(LAYERS.adapters.hosts, allowed), []);
});

it("the github adapter depends only on itself, its generated client and adapter codecs", async () => {
	const allowed = globOf(
		LAYERS.adapters.github,
		LAYERS.adapters.generatedGithub,
		...ADAPTER_CODECS,
	);
	assert.deepEqual(await dependsOnlyOn(LAYERS.adapters.github, allowed), []);
});

it("the azure adapter depends only on itself, its generated client and adapter codecs", async () => {
	const allowed = globOf(
		LAYERS.adapters.azure,
		LAYERS.adapters.generatedAzure,
		...ADAPTER_CODECS,
	);
	assert.deepEqual(await dependsOnlyOn(LAYERS.adapters.azure, allowed), []);
});

it("the git adapter depends only on itself and adapter codecs", async () => {
	const allowed = globOf(LAYERS.adapters.git, ...ADAPTER_CODECS);
	assert.deepEqual(await dependsOnlyOn(LAYERS.adapters.git, allowed), []);
});

it("the memory store depends only on itself and persistence codecs", async () => {
	const allowed = globOf(
		LAYERS.persistence.memory,
		LAYERS.codecs.persistence,
		...DOMAIN,
	);
	assert.deepEqual(await dependsOnlyOn(LAYERS.persistence.memory, allowed), []);
});

it("the disk store depends only on itself, schemas, its generated contracts and persistence codecs", async () => {
	const allowed = globOf(
		LAYERS.persistence.disk,
		"schemas/**",
		LAYERS.persistence.generated,
		LAYERS.codecs.persistence,
		...DOMAIN,
	);
	assert.deepEqual(await dependsOnlyOn(LAYERS.persistence.disk, allowed), []);
});

it("the not yet implemented adapters depend only on themselves and the domain", async () => {
	const allowed = globOf(LAYERS.adapters.notYetImplemented, ...DOMAIN);
	assert.deepEqual(
		await dependsOnlyOn(LAYERS.adapters.notYetImplemented, allowed),
		[],
	);
});
