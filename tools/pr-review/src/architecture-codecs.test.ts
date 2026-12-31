import assert from "node:assert/strict";
import { test as it } from "node:test";
import { projectFiles } from "archunit";
import mainContract from "../schemas/review-tool.openapi.json" with {
	type: "json",
};
import subContract from "../schemas/review-tool-probe.openapi.json" with {
	type: "json",
};
import {
	ACTORS,
	ALLOWED_ADAPTER_CODECS,
	actualCodecFiles,
	expectedCommandCodecs,
	globOf,
	PRODUCTION_LAYERS as LAYERS,
	neverDependsOn,
	TSCONFIG_PATH,
} from "./architecture.ts";

const GENERATED_CODECS_IMPORT = /generated\/codecs\//u;

const FORBIDDEN_FOR_MAIN_CODECS = globOf(
	ACTORS.sub.codecs,
	LAYERS.codecs.adapters,
	ACTORS.sub.contract,
	LAYERS.adapters.all,
	LAYERS.adapters.generated,
);

const FORBIDDEN_FOR_SUB_CODECS = globOf(
	ACTORS.main.codecs,
	LAYERS.codecs.adapters,
	ACTORS.main.contract,
	LAYERS.adapters.all,
	LAYERS.adapters.generated,
);

const FORBIDDEN_FOR_ADAPTER_CODECS = globOf(
	ACTORS.main.codecs,
	ACTORS.sub.codecs,
	LAYERS.client.generated,
);

it("main codecs match main OpenAPI operations 1-to-1", () => {
	assert.deepEqual(
		actualCodecFiles("src/codecs/main"),
		expectedCommandCodecs(mainContract),
	);
});

it("sub codecs match sub OpenAPI operations 1-to-1", () => {
	assert.deepEqual(
		actualCodecFiles("src/codecs/sub"),
		expectedCommandCodecs(subContract),
	);
});

it("adapter codecs match the explicitly named adapter codecs", () => {
	assert.deepEqual(actualCodecFiles("src/codecs/adapters"), [
		...ALLOWED_ADAPTER_CODECS,
	]);
});

it("no non-test codec file sits directly under src/codecs", () => {
	assert.deepEqual(actualCodecFiles("src/codecs"), []);
});

it("codec subfolders are isolated from each other and from foreign contracts", async () => {
	const checks = await Promise.all([
		neverDependsOn(ACTORS.main.codecs, FORBIDDEN_FOR_MAIN_CODECS),
		neverDependsOn(ACTORS.sub.codecs, FORBIDDEN_FOR_SUB_CODECS),
		neverDependsOn(LAYERS.codecs.adapters, FORBIDDEN_FOR_ADAPTER_CODECS),
	]);

	assert.deepEqual(checks.flat(), []);
});

it("host adapter codecs are isolated from foreign generated host clients", async () => {
	const checks = await Promise.all([
		neverDependsOn(
			"src/codecs/adapters/github-*.ts",
			LAYERS.adapters.generatedAzure,
		),
		neverDependsOn(
			"src/codecs/adapters/azure-*.ts",
			LAYERS.adapters.generatedGithub,
		),
		neverDependsOn("src/codecs/adapters/git-*.ts", LAYERS.adapters.generated),
	]);

	assert.deepEqual(checks.flat(), []);
});

it("nothing in src imports from generated/codecs", async () => {
	const violations = await projectFiles(TSCONFIG_PATH)
		.inPath("src/**", {
			except: { inPath: "src/architecture-codecs.test.ts" },
		})
		.should()
		.adhereTo(
			(file: { readonly content: string }): boolean =>
				!GENERATED_CODECS_IMPORT.test(file.content),
			"Do not import from generated/codecs; generated/codecs is forbidden",
		)
		.check();

	assert.deepEqual(violations, []);
});

it("client subfolders only use their own client codecs", async () => {
	const checks = await Promise.all([
		neverDependsOn(ACTORS.main.client, ACTORS.sub.codecs),
		neverDependsOn(ACTORS.sub.client, ACTORS.main.codecs),
		neverDependsOn(LAYERS.client.all, LAYERS.codecs.adapters),
	]);

	assert.deepEqual(checks.flat(), []);
});
