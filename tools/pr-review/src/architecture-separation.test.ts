import assert from "node:assert/strict";
import { test as it } from "node:test";
import { projectFiles } from "archunit";
import {
	dependsOnlyOn,
	neverDependsOn,
	othersNeverDependOn,
	TSCONFIG_PATH,
} from "./architecture.ts";

const MOCK_HOST = "{src/mock-server/**,src/generated/mock-server/**}";
const INTEGRATION_TESTS =
	"{src/integration-test/**,src/generated/integration-test/**}";

const GENERATED_FILE = /\.g\.ts$/u;
const NARROW_TEST = /\.narrow-test\.ts$/u;
const TEST_SUPPORT = /\.test-support\.ts$/u;
const TEST = /\.(?:test|test-support|narrow-test)\.ts$/u;
const DOMAIN_VALUE_IMPORT =
	/import\s+(?!type\b)[^;]*?from\s+["'](?:\.\.\/)+domain\//u;
const ZOD_PARSE_CALL = /(?<!JSON)\.(?:parse|safeParse)\(/gu;

const ENTRY_POINTS =
	"{src/client/main/review-tool.ts,src/client/sub/review-tool-probe.ts}";

const THREE_PARSE_FILES =
	"{src/client/common/parsing.ts,src/client/common/rule-files.ts,src/persistence/disk/review-file.ts}";

it("only the entry points depend on adapters or persistence", async () => {
	const violations = await projectFiles(TSCONFIG_PATH)
		.inPath("src/client/**", { except: { inPath: ENTRY_POINTS } })
		.shouldNot()
		.dependOnFiles()
		.inPath("{src/adapters/**,src/persistence/**}")
		.check({ allowEmptyTests: true });

	assert.deepEqual(violations, []);
});

const EXEMPT_FROM_OPAQUE =
	/(?:not-yet-implemented|\.(?:test|test-support|narrow-test)\.ts$)/u;
const EXEMPT_FROM_NO_PARSE =
	/(?:parsing\.ts$|rule-files\.ts$|review-file\.ts$|\.(?:test|test-support|narrow-test)\.ts$)/u;

it("only the domain and the codecs import values from the domain", async () => {
	const violations = await projectFiles(TSCONFIG_PATH)
		.inPath(
			"{src/controller/**,src/client/**,src/adapters/**,src/persistence/**}",
			{
				except: {
					inPath: EXEMPT_FROM_OPAQUE,
				},
			},
		)
		.should()
		.adhereTo(
			(file: { readonly content: string }): boolean =>
				!DOMAIN_VALUE_IMPORT.test(file.content),
			"Outside domain and codecs, domain objects are opaque: use import type only",
		)
		.check({ allowEmptyTests: true });

	assert.deepEqual(violations, []);
});

it("zod parse is called only in the three raw input files, once each", async () => {
	const forbidden = await projectFiles(TSCONFIG_PATH)
		.inPath(
			"{src/domain/**,src/controller/**,src/codecs/**,src/client/**,src/adapters/**,src/persistence/**}",
			{
				except: {
					inPath: EXEMPT_FROM_NO_PARSE,
				},
			},
		)
		.should()
		.adhereTo(
			(file: { readonly content: string }): boolean =>
				!ZOD_PARSE_CALL.test(file.content),
			"zod.parse is allowed only in the three raw input files",
		)
		.check({ allowEmptyTests: true });

	const allowed = await projectFiles(TSCONFIG_PATH)
		.inPath(THREE_PARSE_FILES)
		.should()
		.adhereTo(
			(file: { readonly content: string }): boolean =>
				Array.from(file.content.matchAll(ZOD_PARSE_CALL)).length === 1,
			"Each raw input file may call zod.parse at most once",
		)
		.check({ allowEmptyTests: true });

	assert.deepEqual([...forbidden, ...allowed], []);
});

it("nothing depends on an entry point", async () => {
	assert.deepEqual(await othersNeverDependOn(ENTRY_POINTS), []);
});

it("the main controller never depends on the sub controller", async () => {
	assert.deepEqual(
		await neverDependsOn("src/controller/main/**", "src/controller/sub/**"),
		[],
	);
});

it("the sub controller never depends on the main controller", async () => {
	assert.deepEqual(
		await neverDependsOn("src/controller/sub/**", "src/controller/main/**"),
		[],
	);
});

it("the main client never depends on the sub client or the sub controller", async () => {
	assert.deepEqual(
		await neverDependsOn(
			"src/client/main/**",
			"{src/client/sub/**,src/controller/sub/**}",
		),
		[],
	);
});

it("the sub client never depends on the main client or the main controller", async () => {
	assert.deepEqual(
		await neverDependsOn(
			"src/client/sub/**",
			"{src/client/main/**,src/controller/main/**}",
		),
		[],
	);
});

it("the mock host depends only on itself and its generated mirror", async () => {
	assert.deepEqual(await dependsOnlyOn("src/mock-server/**", MOCK_HOST), []);
});

it("no other folder depends on the mock host or its generated mirror", async () => {
	assert.deepEqual(await othersNeverDependOn(MOCK_HOST), []);
});

it("the integration tests depend only on themselves and their generated mirror", async () => {
	assert.deepEqual(
		await dependsOnlyOn("src/integration-test/**", INTEGRATION_TESTS),
		[],
	);
});

it("no other folder depends on the integration tests or their generated mirror", async () => {
	assert.deepEqual(await othersNeverDependOn(INTEGRATION_TESTS), []);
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

it("narrow tests exist only beside adapters and persistence", async () => {
	const violations = await projectFiles(TSCONFIG_PATH)
		.inPath(NARROW_TEST, {
			except: { inPath: "{src/adapters/**,src/persistence/**}" },
		})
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
