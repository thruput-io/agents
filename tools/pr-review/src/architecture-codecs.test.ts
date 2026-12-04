import assert from "node:assert/strict";
import { test as it } from "node:test";
import mainContract from "../schemas/review-tool.openapi.json" with {
	type: "json",
};
import subContract from "../schemas/review-tool-probe.openapi.json" with {
	type: "json",
};
import {
	ACTORS,
	ALLOWED_ADAPTER_CODECS,
	ALLOWED_PERSISTENCE_CODECS,
	actualCodecFiles,
	expectedCommandCodecs,
	globOf,
	PRODUCTION_LAYERS as LAYERS,
	neverDependsOn,
} from "./architecture.ts";

const FORBIDDEN_FOR_MAIN_CODECS = globOf(
	ACTORS.sub.codecs,
	LAYERS.codecs.persistence,
	LAYERS.codecs.adapters,
	LAYERS.persistence.generated,
	ACTORS.sub.contract,
);

const FORBIDDEN_FOR_SUB_CODECS = globOf(
	ACTORS.main.codecs,
	LAYERS.codecs.persistence,
	LAYERS.codecs.adapters,
	LAYERS.persistence.generated,
	ACTORS.main.contract,
);

const FORBIDDEN_FOR_PERSISTENCE_CODECS = globOf(
	ACTORS.main.codecs,
	ACTORS.sub.codecs,
	LAYERS.codecs.adapters,
	LAYERS.client.generated,
);

const FORBIDDEN_FOR_ADAPTER_CODECS = globOf(
	ACTORS.main.codecs,
	ACTORS.sub.codecs,
	LAYERS.codecs.persistence,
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

it("persistence codecs match the explicitly named persistence codecs", () => {
	assert.deepEqual(actualCodecFiles("src/codecs/persistence"), [
		...ALLOWED_PERSISTENCE_CODECS,
	]);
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
		neverDependsOn(LAYERS.codecs.persistence, FORBIDDEN_FOR_PERSISTENCE_CODECS),
		neverDependsOn(LAYERS.codecs.adapters, FORBIDDEN_FOR_ADAPTER_CODECS),
	]);

	assert.deepEqual(checks.flat(), []);
});

it("client subfolders only use their own client codecs", async () => {
	const nonClientCodecs = globOf(
		LAYERS.codecs.persistence,
		LAYERS.codecs.adapters,
	);
	const checks = await Promise.all([
		neverDependsOn(ACTORS.main.client, ACTORS.sub.codecs),
		neverDependsOn(ACTORS.sub.client, ACTORS.main.codecs),
		neverDependsOn(LAYERS.client.all, nonClientCodecs),
	]);

	assert.deepEqual(checks.flat(), []);
});
