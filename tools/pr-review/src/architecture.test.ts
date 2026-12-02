import assert from "node:assert/strict";
import { test as it } from "node:test";
import { projectFiles } from "archunit";
import {
	CODECS,
	DOMAIN,
	dependsOnlyOn,
	TSCONFIG_PATH,
} from "./architecture.ts";

const LAYOUT =
	"{src/client/main/**,src/client/sub/**,src/client/common/**,src/controller/main/**,src/controller/sub/**,src/controller/common/**,src/domain/**,src/codecs/**,src/adapters/github/**,src/adapters/azure/**,src/adapters/git/**,src/persistence/memory/**,src/persistence/disk/**,src/adapters/not-yet-implemented/**,src/generated/domain/**,src/generated/client/**,src/generated/adapters/**,src/generated/persistence/**,src/generated/mock-server/**,src/generated/integration-test/**,src/integration-test/**,src/mock-server/**,src/architecture.ts,src/architecture.test.ts,src/architecture-separation.test.ts}";

const UNKNOWN_TYPE =
	/(?:[:<,|&(=]|=>|\bas|\bextends|\bkeyof)\s*unknown\b(?!-)/u;

it("every file in src lives in a folder of the layout", async () => {
	const violations = await projectFiles(TSCONFIG_PATH)
		.inPath("src/**", { except: { inPath: LAYOUT } })
		.should()
		.adhereTo(
			(): boolean => false,
			"The file is outside the folders of the layout",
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
		.inPath("{src/**,scripts/**}")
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
	assert.deepEqual(await dependsOnlyOn("src/domain/**", `{${DOMAIN}}`), []);
});

it("the generated domain depends only on itself", async () => {
	assert.deepEqual(
		await dependsOnlyOn("src/generated/domain/**", "src/generated/domain/**"),
		[],
	);
});

it("the controller depends only on the controller and the domain", async () => {
	assert.deepEqual(
		await dependsOnlyOn("src/controller/**", `{src/controller/**,${DOMAIN}}`),
		[],
	);
});

it("the codecs depend only on the codecs, the domain and generated boundary contracts", async () => {
	assert.deepEqual(
		await dependsOnlyOn(
			"src/codecs/**",
			`{${CODECS},src/generated/client/**,src/generated/persistence/**}`,
		),
		[],
	);
});

const CLIENT_ENTRY_POINTS =
	"{src/client/main/review-tool.ts,src/client/sub/review-tool-probe.ts}";

it("the client depends only on itself, its generated contracts, the controller, the codecs and the domain", async () => {
	const violations = await projectFiles(TSCONFIG_PATH)
		.inPath("src/client/**", { except: { inPath: CLIENT_ENTRY_POINTS } })
		.shouldNot()
		.dependOnFiles()
		.inPath("src/**", {
			except: {
				inPath: `{src/client/**,src/generated/client/**,src/controller/**,${CODECS}}`,
			},
		})
		.check({ allowEmptyTests: true });

	assert.deepEqual(violations, []);
});

const ADAPTER_CODECS = "src/codecs/**,src/domain/**";

it("the github adapter depends only on itself, its generated client and the codecs", async () => {
	assert.deepEqual(
		await dependsOnlyOn(
			"src/adapters/github/**",
			`{src/adapters/github/**,src/generated/adapters/github/**,${ADAPTER_CODECS}}`,
		),
		[],
	);
});

it("the azure adapter depends only on itself, its generated client and the codecs", async () => {
	assert.deepEqual(
		await dependsOnlyOn(
			"src/adapters/azure/**",
			`{src/adapters/azure/**,src/generated/adapters/azure/**,${ADAPTER_CODECS}}`,
		),
		[],
	);
});

it("the git adapter depends only on itself and the codecs", async () => {
	assert.deepEqual(
		await dependsOnlyOn(
			"src/adapters/git/**",
			`{src/adapters/git/**,${ADAPTER_CODECS}}`,
		),
		[],
	);
});

it("the memory store depends only on itself and the codecs", async () => {
	assert.deepEqual(
		await dependsOnlyOn(
			"src/persistence/memory/**",
			`{src/persistence/memory/**,${CODECS}}`,
		),
		[],
	);
});

it("the disk store depends only on itself, its generated contracts and the codecs", async () => {
	assert.deepEqual(
		await dependsOnlyOn(
			"src/persistence/disk/**",
			`{src/persistence/disk/**,src/generated/persistence/**,${CODECS}}`,
		),
		[],
	);
});

it("the not yet implemented adapters depend only on themselves and the domain", async () => {
	assert.deepEqual(
		await dependsOnlyOn(
			"src/adapters/not-yet-implemented/**",
			`{src/adapters/not-yet-implemented/**,${DOMAIN}}`,
		),
		[],
	);
});
