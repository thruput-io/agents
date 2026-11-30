import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { Change } from "../../domain/change.ts";
import type { NotReviewable } from "../../domain/host.ts";
import { HostError } from "../../domain/host-error.ts";
import type { Session } from "../../domain/session.ts";
import type { TargetUrl } from "../../domain/target-url.ts";
import { UnknownFormat } from "../../domain/unknown-format.ts";
import { sessionAt } from "../../perimeters/session.test-support.ts";
import { TargetUrlCodec } from "../../perimeters/values.ts";
import { type Git, gitHostOver } from "./git-host.ts";

const url: TargetUrl = TargetUrlCodec.decode(
	"https://host.test/change.git@main..feature",
);
const workdir: Session = sessionAt("/work");

const getChange = (
	git: Git,
	given: TargetUrl,
): Effect.Effect<Change, NotReviewable> =>
	gitHostOver(git)
		.canHandle(given)
		.pipe(Effect.flatMap((handled) => handled.getChange(workdir)));

it("get change clones the remote into the workdir and takes the diff of the range", async () => {
	const asked: (readonly string[])[] = [];
	const git: Git = (gitArguments: readonly string[]): Promise<string> => {
		asked.push(gitArguments);

		return Promise.resolve("");
	};

	await Effect.runPromise(getChange(git, url));

	assert.deepEqual(asked, [
		[
			"clone",
			"--quiet",
			"--bare",
			"https://host.test/change.git",
			"/work/repository.git",
		],
		["-C", "/work/repository.git", "diff", "--unified=3", "main...feature"],
	]);
});

it("get change answers a change when git answers", async () => {
	const git: Git = (): Promise<string> => Promise.resolve("");
	const change = await Effect.runPromise(getChange(git, url));

	assert.equal(change instanceof Change, true);
});

it("get change fails with a host error when git fails", async () => {
	const git: Git = (): Promise<string> =>
		Promise.reject(new Error("no remote"));
	const failed = await Effect.runPromise(Effect.flip(getChange(git, url)));

	assert.equal(failed instanceof HostError, true);
});

it("can handle does not ask git about an address of an unknown format", async () => {
	const asked: (readonly string[])[] = [];
	const git: Git = (gitArguments: readonly string[]): Promise<string> => {
		asked.push(gitArguments);

		return Promise.resolve("");
	};
	const failed = await Effect.runPromise(
		Effect.flip(
			getChange(git, TargetUrlCodec.decode("https://host.test/change")),
		),
	);

	assert.deepEqual([failed instanceof UnknownFormat, asked], [true, []]);
});
