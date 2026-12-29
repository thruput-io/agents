import assert from "node:assert/strict";
import { test as it } from "node:test";
import { zipSync } from "fflate";
import { TargetUrl } from "../../domain/target-url.ts";
import {
	HTTP_OK,
	jsonResponse,
	runHostFlow,
} from "../shared/host-fetch.test-support.ts";
import { GitHubHost } from "./github-host.ts";

const enc = new TextEncoder();
const HTTP_FOUND = 302;

const prPayload: object = Object.fromEntries([
	["state", "open"],
	["mergeable_state", "clean"],
	["additions", 1],
	["deletions", 0],
	["changed_files", 1],
	["base", { sha: "base-sha" }],
	["head", { sha: "head-sha" }],
]);

const zipRedirect = (): Response =>
	new Response(undefined, {
		status: HTTP_FOUND,
		headers: { location: "https://codeload.test/zip" },
	});

it("GitHubHost fetches PR change, strips zipball root dir, and posts review", async () => {
	const zipBytes = zipSync({ "org-repo-sha/a.ts": enc.encode("hello\n") });
	const [actual, expected] = await runHostFlow(
		GitHubHost.create({}),
		[TargetUrl.of("https://github.com/org/repo/pull/7"), "/tmp/gh-sess"],
		[
			jsonResponse(prPayload),
			zipRedirect(),
			zipRedirect(),
			new Response(new Uint8Array(zipBytes), { status: HTTP_OK }),
			new Response(new Uint8Array(zipBytes), { status: HTTP_OK }),
			jsonResponse(prPayload),
			jsonResponse({ id: 99 }, HTTP_OK),
		],
	);
	assert.deepEqual(actual, expected);
});
