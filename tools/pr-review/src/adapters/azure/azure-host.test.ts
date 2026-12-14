import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test as it } from "node:test";
import { Effect } from "effect";
import { strToU8, unzipSync, zipSync } from "fflate";
import type {
	AzurePullSnapshot,
	AzureThreadEntry,
} from "../../codecs/adapters/azure-change.ts";
import { AlreadyReviewed, HostError, Refused } from "../../domain/errors.ts";
import type { NotReviewable } from "../../domain/index.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import type { CreatedThreadOutput } from "../../generated/adapters/azure/azure.g.ts";
import { type AzureClient, createAzureClient } from "./azure-client.ts";
import { AzureHost } from "./azure-host.ts";

const HTTP_NON_AUTHORITATIVE = 203;
const prUrl = TargetUrl.of(
	"https://dev.azure.com/org/proj/_git/repo/pullrequest/42",
);

const samplePr: AzurePullSnapshot = {
	status: "active",
	mergeStatus: "succeeded",
	baseSha: "base111",
	headSha: "head222",
};

const clientWith = (overrides: Partial<AzureClient> = {}): AzureClient => ({
	getPull: (): Effect.Effect<AzurePullSnapshot, HostError> =>
		Effect.succeed(samplePr),
	listThreads: (): Effect.Effect<readonly AzureThreadEntry[], HostError> =>
		Effect.succeed([]),
	downloadZipball: (): Effect.Effect<Uint8Array, HostError> =>
		Effect.succeed(zipSync({ "src/a.cs": strToU8("class A {}") })),
	createThread: (): Effect.Effect<CreatedThreadOutput, HostError> =>
		Effect.succeed({ id: 1 }),
	getReviewerId: (): Effect.Effect<string, HostError> =>
		Effect.succeed("rev-1"),
	castVote: (): Effect.Effect<void, HostError> => Effect.void,
	...overrides,
});

const failureOf = (overrides: Partial<AzureClient>): Promise<NotReviewable> =>
	Effect.runPromise(
		Effect.flip(AzureHost.create(clientWith(overrides)).getChange(prUrl)),
	);

it("getChange fetches base and head zipballs for an active Azure PR", async () => {
	const host = AzureHost.create(clientWith());

	const packaged = await Effect.runPromise(host.getChange(prUrl));
	const [returnedUrl, base, head] = await Effect.runPromise(
		packaged.readArchives(),
	);

	assert.deepEqual(
		[
			returnedUrl,
			base.readBytes((b) => Object.keys(unzipSync(b))),
			head.readBytes((b) => Object.keys(unzipSync(b))),
		],
		[prUrl, ["src/a.cs"], ["src/a.cs"]],
	);
});

it("getChange rejects already-reviewed, conflicted, completed, and failing PRs", async () => {
	const reviewedThread: AzureThreadEntry = {
		deleted: false,
		firstComment: "**Verdict: approve**\n\nChecked at head222",
	};

	const results = await Promise.all([
		failureOf({ listThreads: () => Effect.succeed([reviewedThread]) }),
		failureOf({
			getPull: () => Effect.succeed({ ...samplePr, status: "completed" }),
		}),
		failureOf({
			getPull: () => Effect.succeed({ ...samplePr, mergeStatus: "conflicts" }),
		}),
		failureOf({ getPull: () => Effect.fail(HostError) }),
	]);

	assert.deepEqual(results, [AlreadyReviewed, Refused, Refused, HostError]);
});

it("createAzureClient downloads zipball from the parsed items URL", async () => {
	const rawZip = zipSync({ "src/a.cs": strToU8("class A {}") });
	const seen: URL[] = [];
	const okClient = createAzureClient((input) => {
		seen.push(new URL(String(input)));
		return Promise.resolve(new Response(Buffer.from(rawZip)));
	});

	const packaged = await Effect.runPromise(
		AzureHost.create({
			...clientWith(),
			downloadZipball: okClient.downloadZipball,
		}).getChange(prUrl),
	);
	const [, base] = await Effect.runPromise(packaged.readArchives());

	assert.deepEqual(
		[
			seen[0]?.searchParams.get("$format"),
			base.readBytes((b) => Object.keys(unzipSync(b))),
		],
		["zip", ["src/a.cs"]],
	);
});

it("createAzureClient rejects HTTP 203 sign-in pages as HostError", async () => {
	const authFailClient = createAzureClient(() =>
		Promise.resolve(
			new Response("<html>Sign in</html>", { status: HTTP_NON_AUTHORITATIVE }),
		),
	);

	const signInFail = await Effect.runPromise(
		Effect.flip(AzureHost.create(authFailClient).getChange(prUrl)),
	);

	assert.equal(signInFail, HostError);
});
