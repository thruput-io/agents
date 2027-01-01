import assert from "node:assert/strict";
import { test as it, mock } from "node:test";
import { Effect } from "effect";
import { unzipSync, zipSync } from "fflate";
import type { Archive } from "../../domain/archive.ts";
import type { PackagedChange } from "../../domain/packaged-change.ts";
import type { ReviewThreads } from "../../domain/review-threads.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import type { PullRequestThreadsQuery } from "../../generated/adapters/github/graphql.ts";
import {
	HTTP_OK,
	jsonResponse,
	nextResponse,
	runHostFlow,
} from "../shared/host-fetch.test-support.ts";
import { GitHubHost } from "./github-host.ts";

type ThreadTarget = Parameters<ReviewThreads["deliverTo"]>[0];
type ThreadManifest = Parameters<ThreadTarget["acceptThreads"]>[0];

const enc = new TextEncoder();
const dec = new TextDecoder();
const HTTP_FOUND = 302;
const FINDING =
	"**[No silent catch](https://thruput.se/agents/#no-silent-catch)**\n\nFix";

const prPayload: object = Object.fromEntries([
	["state", "open"],
	["mergeable_state", "clean"],
	["additions", 1],
	["deletions", 0],
	["changed_files", 1],
	["base", { sha: "base-sha" }],
	["head", { sha: "head-sha" }],
]);

const initialGraphql: PullRequestThreadsQuery = {
	viewer: { login: "bot" },
	repository: {
		pullRequest: {
			author: { login: "alice" },
			reviews: { nodes: [] },
			reviewThreads: { nodes: [] },
		},
	},
};

const rereviewGraphql: PullRequestThreadsQuery = {
	viewer: { login: "bot" },
	repository: {
		pullRequest: {
			author: { login: "alice" },
			reviews: {
				nodes: [
					{ author: { login: "bot" }, commit: { oid: "prior-sha" }, body: "r" },
				],
			},
			reviewThreads: {
				nodes: [
					{
						id: "t-1",
						isResolved: false,
						path: "a.ts",
						line: 2,
						originalLine: 2,
						resolvedBy: undefined,
						comments: {
							nodes: [{ author: { login: "bot" }, body: FINDING }],
						},
					},
				],
			},
		},
	},
};

const expectedManifest: ThreadManifest = {
	threads: [
		{
			status: "open",
			id: "t-1",
			ruleId: "No silent catch",
			anchor: { file: "a.ts", line: 2 },
			revisit: "firstRevisit",
			comments: [{ author: "reviewer", body: FINDING }],
		},
	],
};

const zipRedirect = (): Response =>
	new Response(undefined, {
		status: HTTP_FOUND,
		headers: { location: "https://codeload.test/zip" },
	});

const changeResponses = (zipBytes: Uint8Array): Response[] => [
	jsonResponse(prPayload),
	zipRedirect(),
	zipRedirect(),
	new Response(new Uint8Array(zipBytes), { status: HTTP_OK }),
	new Response(new Uint8Array(zipBytes), { status: HTTP_OK }),
];

const unpackEntries = (bytes: Uint8Array): Record<string, string> => {
	const files = unzipSync(bytes);
	const pairs = Object.keys(files).map((name) => [
		name,
		dec.decode(files[name]),
	]);
	return Object.fromEntries(pairs);
};

const readPrior = (
	change: PackagedChange,
): {
	readonly priorFiles: readonly Record<string, string>[];
	readonly manifests: readonly ThreadManifest[];
} => {
	const priorFiles: Record<string, string>[] = [];
	const manifests: ThreadManifest[] = [];
	change.deliverPriorArchiveTo({
		acceptPriorArchive: (archive: Archive): void => {
			priorFiles.push(archive.readBytes(unpackEntries));
		},
	});
	change.deliverThreadsTo({
		acceptReviewThreads: (threads: ReviewThreads): void => {
			threads.deliverTo({
				acceptThreads: (manifest: ThreadManifest): void => {
					manifests.push(manifest);
				},
			});
		},
	});
	return { priorFiles, manifests };
};

it("GitHubHost fetches PR change, strips zipball root dir, and posts review", async () => {
	const zipBytes = zipSync({ "org-repo-sha/a.ts": enc.encode("hello\n") });
	const [actual, expected] = await runHostFlow(
		GitHubHost.create({}),
		[TargetUrl.of("https://github.com/org/repo/pull/7"), "/tmp/gh-sess"],
		[
			...changeResponses(zipBytes),
			jsonResponse({ data: initialGraphql }),
			jsonResponse(prPayload),
			jsonResponse({ id: 99 }, HTTP_OK),
		],
	);
	assert.deepEqual(actual, expected);
});

it("GitHubHost.getChange downloads prior archive and decodes threads on re-review", async () => {
	const baseHeadZip = zipSync({ "org-repo-sha/a.ts": enc.encode("head\n") });
	const priorZip = zipSync({ "org-repo-prior/a.ts": enc.encode("prior\n") });
	const responses = [
		...changeResponses(baseHeadZip),
		jsonResponse({ data: rereviewGraphql }),
		zipRedirect(),
		new Response(new Uint8Array(priorZip), { status: HTTP_OK }),
	];
	const mocked = mock.method(
		globalThis,
		"fetch",
		(): Promise<Response> => nextResponse(responses),
	);
	const change = await Effect.runPromise(
		GitHubHost.create({}).getChange(
			TargetUrl.of("https://github.com/org/repo/pull/7"),
		),
	);
	mocked.mock.restore();
	const { priorFiles, manifests } = readPrior(change);

	assert.deepEqual(
		{ priorFiles, manifests },
		{ priorFiles: [{ "a.ts": "prior\n" }], manifests: [expectedManifest] },
	);
});
