import assert from "node:assert/strict";
import { test as it } from "node:test";
import { zipSync } from "fflate";
import { TargetUrl } from "../../domain/target-url.ts";
import {
	HTTP_OK,
	jsonResponse,
	runHostFlow,
} from "../shared/host-fetch.test-support.ts";
import { AzureHost } from "./azure-host.ts";

const enc = new TextEncoder();
const HTTP_CREATED = 201;

const prPayload = {
	pullRequestId: 42,
	status: "active",
	mergeStatus: "succeeded",
	lastMergeSourceCommit: { commitId: "head-1" },
	lastMergeTargetCommit: { commitId: "base-1" },
	repository: { project: { name: "proj" }, name: "repo" },
};

it("AzureHost fetches PR change, downloads commit zips, and posts report", async () => {
	const zipBytes = zipSync({ "a.ts": enc.encode("hello\n") });
	const [actual, expected] = await runHostFlow(
		AzureHost.create({}),
		[
			TargetUrl.of("https://dev.azure.com/org/proj/_git/repo/pullrequest/42"),
			"/tmp/az-sess",
		],
		[
			jsonResponse(prPayload),
			new Response(new Blob([zipBytes]), { status: HTTP_OK }),
			new Response(new Blob([zipBytes]), { status: HTTP_OK }),
			jsonResponse(prPayload),
			jsonResponse(
				{
					id: 1,
					displayName: "ledger.md",
					url: "https://dev.azure.com/att/1",
					author: { id: "bot-1" },
				},
				HTTP_CREATED,
			),
			jsonResponse({}, HTTP_OK),
		],
	);
	assert.deepEqual(actual, expected);
});
