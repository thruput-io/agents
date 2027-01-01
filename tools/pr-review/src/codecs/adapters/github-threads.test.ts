import assert from "node:assert/strict";
import { test as it } from "node:test";
import type {
	GitHubThreadNode,
	PullRequestThreadsQuery,
} from "../../generated/adapters/github/graphql.ts";
import type { ThreadManifestOutput } from "../../generated/domain/domain.g.ts";
import { decode } from "./github-review.ts";

const AGENTS_URL = "https://thruput.se/agents/";

const finding = (rule: string, slug: string, text: string): string =>
	`**[${rule}](${AGENTS_URL}#${slug})**\n\n${text}`;

const threadNode = (
	id: string,
	overrides: Partial<GitHubThreadNode>,
): GitHubThreadNode => ({
	id,
	isResolved: false,
	path: "src/a.ts",
	line: 12,
	originalLine: 10,
	resolvedBy: undefined,
	comments: { nodes: [] },
	...overrides,
});

const openBody = finding("No silent catch", "no-silent-catch", "Fix");
const closedBody = finding("Delete unused", "delete-unused", "Dead");
const fileBody = finding("Stated purpose", "stated-purpose", "Why");

const sampleThreadsQuery: PullRequestThreadsQuery = {
	viewer: { login: "bot" },
	repository: {
		pullRequest: {
			author: { login: "alice" },
			reviews: { nodes: [] },
			reviewThreads: {
				nodes: [
					threadNode("t-open", {
						comments: {
							nodes: [
								{ author: { login: "bot" }, body: openBody },
								{ author: { login: "alice" }, body: "Done" },
							],
						},
					}),
					threadNode("t-closed", {
						isResolved: true,
						path: "src/b.ts",
						line: undefined,
						originalLine: 4,
						resolvedBy: { login: "alice" },
						comments: {
							nodes: [
								{ author: { login: "bot" }, body: closedBody },
								{ author: { login: "carol" }, body: "Third opinion" },
								{ author: { login: "bot" }, body: "Still dead" },
							],
						},
					}),
					threadNode("t-file", {
						path: "src/c.ts",
						line: undefined,
						originalLine: undefined,
						comments: { nodes: [{ author: { login: "bot" }, body: fileBody }] },
					}),
					threadNode("t-viewer", {
						isResolved: true,
						path: "src/d.ts",
						resolvedBy: { login: "bot" },
						comments: { nodes: [{ author: { login: "bot" }, body: openBody }] },
					}),
					threadNode("t-human", {
						path: "src/e.ts",
						comments: {
							nodes: [{ author: { login: "carol" }, body: "Nice refactor" }],
						},
					}),
				],
			},
		},
	},
};

const expectedManifest: ThreadManifestOutput = {
	threads: [
		{
			status: "open",
			id: "t-open",
			ruleId: "No silent catch",
			anchor: { file: "src/a.ts", line: 12 },
			revisit: "firstRevisit",
			comments: [
				{ author: "reviewer", body: openBody },
				{ author: "author", body: "Done" },
			],
		},
		{
			status: "authorClosed",
			id: "t-closed",
			ruleId: "Delete unused",
			anchor: { file: "src/b.ts", line: 4 },
			revisit: "reopenCapped",
			comments: [
				{ author: "reviewer", body: closedBody },
				{ author: "thirdDeveloper", body: "Third opinion" },
				{ author: "reviewer", body: "Still dead" },
			],
		},
		{
			status: "open",
			id: "t-file",
			ruleId: "Stated purpose",
			anchor: { file: "src/c.ts" },
			revisit: "firstRevisit",
			comments: [{ author: "reviewer", body: fileBody }],
		},
	],
};

it("decode.priorThreads decodes statuses, roles, revisit stages, anchors, and filters threads", () => {
	const gotManifests: ThreadManifestOutput[] = [];
	decode.priorThreads(sampleThreadsQuery).deliverTo({
		acceptThreads: (m: ThreadManifestOutput): void => {
			gotManifests.push(m);
		},
	});
	assert.deepEqual(gotManifests, [expectedManifest]);
});
