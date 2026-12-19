import assert from "node:assert/strict";
import { test as it } from "node:test";
import { projectFiles } from "archunit";
import {
	ACTORS,
	COMPOSITION_ROOTS,
	dependsOnlyOn,
	globOf,
	ISOLATED_WORLDS,
	PRODUCTION_LAYERS as LAYERS,
	neverDependsOn,
	othersNeverDependOn,
	TSCONFIG_PATH,
} from "./architecture.ts";

const GENERATED_FILE = /\.g\.ts$/u;
const NARROW_TEST = /\.narrow-test\.ts$/u;
const TEST_SUPPORT = /\.test-support\.ts$/u;
const TEST = /\.(?:test|test-support|narrow-test)\.ts$/u;
const NON_INDEX_DOMAIN_IMPORT = /from\s+["'](?:\.\.\/)+domain\/(?!index\.ts)/u;
const DOMAIN_VALUE_IMPORT =
	/import\s+(?!type\b)[^;]*?from\s+["'](?:\.\.\/)+domain\//u;
const CODEC_IDENTIFIER = /\b[a-zA-Z0-9_]+Codec\b/u;
const ZOD_PARSE_CALL = /(?<!JSON)\.(?:parse|safeParse)\(/gu;
const EXEMPT_FROM_OPAQUE = /\.(?:test|test-support|narrow-test)\.ts$/u;
const EXEMPT_FROM_NO_PARSE =
	/(?:(?:parsing|persistance)\.ts$|\.(?:test|test-support|narrow-test)\.ts$)/u;

it("only the composition roots depend on adapters, persistence or runtime", async () => {
	const infrastructure = globOf(
		LAYERS.adapters.all,
		LAYERS.persistence.all,
		LAYERS.runtime.all,
	);
	const violations = await projectFiles(TSCONFIG_PATH)
		.inPath(LAYERS.client.all, { except: { inPath: COMPOSITION_ROOTS } })
		.shouldNot()
		.dependOnFiles()
		.inPath(infrastructure)
		.check({ allowEmptyTests: true });

	assert.deepEqual(violations, []);
});

it("outside domain, codecs and persistence, production code imports domain interfaces only from domain/index.ts", async () => {
	const opaqueConsumers = globOf(
		LAYERS.controller.all,
		LAYERS.client.all,
		LAYERS.adapters.all,
	);
	const violations = await projectFiles(TSCONFIG_PATH)
		.inPath(opaqueConsumers, { except: { inPath: EXEMPT_FROM_OPAQUE } })
		.should()
		.adhereTo(
			(file: { readonly content: string }): boolean =>
				!(
					DOMAIN_VALUE_IMPORT.test(file.content) ||
					NON_INDEX_DOMAIN_IMPORT.test(file.content)
				),
			"Outside domain and codecs, import domain interfaces only via import type from domain/index.ts",
		)
		.check({ allowEmptyTests: true });

	assert.deepEqual(violations, []);
});

const definesCodec = (content: string): boolean =>
	CODEC_IDENTIFIER.test(content);

it("no file outside src/codecs defines a codec", async () => {
	const violations = await projectFiles(TSCONFIG_PATH)
		.inPath("src/**", {
			except: {
				inPath: globOf(
					LAYERS.codecs.all,
					"src/architecture-separation.test.ts",
				),
			},
		})
		.should()
		.adhereTo(
			(file: { readonly content: string }): boolean =>
				!definesCodec(file.content),
			"Codecs belong only in src/codecs/**",
		)
		.check({ allowEmptyTests: true });

	assert.deepEqual(violations, []);
});

it("zod parse is called only in parsing.ts, once", async () => {
	const layers = globOf(
		LAYERS.domain.source,
		LAYERS.controller.all,
		LAYERS.codecs.all,
		LAYERS.client.all,
		LAYERS.adapters.all,
		LAYERS.persistence.all,
		LAYERS.runtime.all,
	);
	const forbidden = await projectFiles(TSCONFIG_PATH)
		.inPath(layers, { except: { inPath: EXEMPT_FROM_NO_PARSE } })
		.should()
		.adhereTo(
			(file: { readonly content: string }): boolean =>
				!ZOD_PARSE_CALL.test(file.content),
			"zod.parse is allowed only in parsing.ts",
		)
		.check({ allowEmptyTests: true });
	const allowed = await projectFiles(TSCONFIG_PATH)
		.inPath(LAYERS.client.parsing)
		.should()
		.adhereTo(
			(file: { readonly content: string }): boolean =>
				Array.from(file.content.matchAll(ZOD_PARSE_CALL)).length === 1,
			"parsing.ts may call zod.parse at most once",
		)
		.check({ allowEmptyTests: true });

	assert.deepEqual([...forbidden, ...allowed], []);
});

it("nothing depends on a composition root", async () => {
	assert.deepEqual(await othersNeverDependOn(COMPOSITION_ROOTS), []);
});

it("main and sub controllers are mutually isolated", async () => {
	const checks = await Promise.all([
		neverDependsOn(ACTORS.main.controller, ACTORS.sub.controller),
		neverDependsOn(ACTORS.sub.controller, ACTORS.main.controller),
	]);
	assert.deepEqual(checks.flat(), []);
});

it("main and sub clients are mutually isolated", async () => {
	const checks = await Promise.all([
		neverDependsOn(
			ACTORS.main.client,
			globOf(ACTORS.sub.client, ACTORS.sub.controller),
		),
		neverDependsOn(
			ACTORS.sub.client,
			globOf(ACTORS.main.client, ACTORS.main.controller),
		),
	]);
	assert.deepEqual(checks.flat(), []);
});

it("mock-server and integration-test are isolated worlds outside src", async () => {
	const { mockServer, integrationTest } = ISOLATED_WORLDS;
	const checks = await Promise.all([
		dependsOnlyOn(mockServer, mockServer),
		othersNeverDependOn(mockServer),
		dependsOnlyOn(integrationTest, integrationTest),
		othersNeverDependOn(integrationTest),
	]);
	assert.deepEqual(checks.flat(), []);
});

it("generated files exist only in the generated folder", async () => {
	const violations = await projectFiles(TSCONFIG_PATH)
		.inPath(GENERATED_FILE, { except: { inPath: "src/generated/**" } })
		.should()
		.adhereTo(
			(): boolean => false,
			"A generated file belongs in the generated folder",
		)
		.check({ allowEmptyTests: true });

	assert.deepEqual(violations, []);
});

it("narrow tests exist only beside adapters, persistence and runtime", async () => {
	const infrastructure = globOf(
		LAYERS.adapters.all,
		LAYERS.persistence.all,
		LAYERS.runtime.all,
	);
	const violations = await projectFiles(TSCONFIG_PATH)
		.inPath(NARROW_TEST, { except: { inPath: infrastructure } })
		.should()
		.adhereTo(
			(): boolean => false,
			"A narrow test tests an adapter or persistence and sits beside it",
		)
		.check({ allowEmptyTests: true });

	assert.deepEqual(violations, []);
});

it("only tests depend on test support", async () => {
	const violations = await projectFiles(TSCONFIG_PATH)
		.inPath("src/**", { except: { inPath: TEST } })
		.shouldNot()
		.dependOnFiles()
		.inPath(TEST_SUPPORT)
		.check({ allowEmptyTests: true });

	assert.deepEqual(violations, []);
});
