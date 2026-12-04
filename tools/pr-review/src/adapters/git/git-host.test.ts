import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import {
	type Response,
	type SimpleGit,
	type SimpleGitOptions,
	type SimpleGitTaskCallback,
	simpleGit,
	type TaskOptions,
} from "simple-git";
import { encodeCheckoutOptions } from "../../codecs/adapters/git-address.ts";
import { Change } from "../../domain/change.ts";
import type { NotReviewable } from "../../domain/host.ts";
import { HostError } from "../../domain/host-error.ts";
import type { PackagedChange } from "../../domain/packaged-change.ts";
import type { Outcome, Poster } from "../../domain/posting.ts";
import { urlAt, workdirAt } from "../../domain/sample.test-support.ts";
import type { TargetUrl } from "../../domain/target-url.ts";
import { UnknownFormat } from "../../domain/unknown-format.ts";
import type { Workdir } from "../../domain/workdir.ts";
import { GitHost } from "./git-host.ts";

type Recorded = readonly (Partial<SimpleGitOptions> | TaskOptions | string)[];

const remote = "https://host.test/change.git";
const url: TargetUrl = urlAt(`${remote}@main..feature`);
const poster: Poster = {
	postReport: (_url: TargetUrl, outcome: Outcome): Effect.Effect<Outcome> =>
		Effect.succeed(outcome),
};
const emptyWorkdir = (): Workdir =>
	workdirAt(mkdtempSync(join(tmpdir(), "unit-git-")));

const getChange = (
	git: (options: Partial<SimpleGitOptions>) => SimpleGit,
	given: TargetUrl,
): Effect.Effect<PackagedChange, NotReviewable> =>
	GitHost.over(git, poster)
		.canHandle(given)
		.pipe(Effect.flatMap((handled) => handled.getChange()));

const recordingGit = (
	asked: Recorded[],
): ((options: Partial<SimpleGitOptions>) => SimpleGit) => {
	const base = simpleGit();
	const record = (call: Recorded): Response<string> => {
		asked.push(call);

		return Object.assign(Promise.resolve(""), base);
	};

	return (options: Partial<SimpleGitOptions>): SimpleGit => ({
		...base,
		listRemote: (args?: TaskOptions): Response<string> => record([args ?? []]),
		clone: (
			...args: readonly [
				string,
				(string | TaskOptions | SimpleGitTaskCallback<string>)?,
				(TaskOptions | SimpleGitTaskCallback<string>)?,
			]
		): Response<string> =>
			record(
				args.filter(
					(
						item:
							| string
							| TaskOptions
							| SimpleGitTaskCallback<string>
							| undefined,
					): item is string | TaskOptions =>
						item !== undefined && typeof item !== "function",
				),
			),
		diff: (args?: TaskOptions): Response<string> =>
			record([options, args ?? []]),
	});
};

it("get change checks the remote and unpacking clones into the repo directory and takes the diff", async () => {
	const asked: Recorded[] = [];
	const change = await Effect.runPromise(
		getChange(recordingGit(asked), url).pipe(
			Effect.flatMap((packaged) => packaged.unpackTo(emptyWorkdir())),
		),
	);
	const { baseDir } = Effect.runSync(encodeCheckoutOptions(change.inSession()));

	assert.deepEqual(asked, [
		[[remote, "main", "feature"]],
		[remote, baseDir, ["--branch", "feature"]],
		[{ baseDir }, ["origin/main...origin/feature"]],
	]);
});

it("get change answers a packaged change that unpacks to a change when git answers", async () => {
	const change = await Effect.runPromise(
		getChange(recordingGit([]), url).pipe(
			Effect.flatMap((packaged) => packaged.unpackTo(emptyWorkdir())),
		),
	);

	assert.equal(change instanceof Change, true);
});

it("get change fails with a host error when git fails", async () => {
	const base = simpleGit();
	const failing = (options: Partial<SimpleGitOptions>): SimpleGit => ({
		...recordingGit([])(options),
		listRemote: (): Response<string> =>
			Object.assign(Promise.reject(new Error("no remote")), base),
	});
	const failed = await Effect.runPromise(Effect.flip(getChange(failing, url)));

	assert.equal(failed instanceof HostError, true);
});

it("can handle does not ask git about an address of an unknown format", async () => {
	const asked: Recorded[] = [];
	const failed = await Effect.runPromise(
		Effect.flip(
			getChange(recordingGit(asked), urlAt("https://host.test/change")),
		),
	);

	assert.deepEqual([failed instanceof UnknownFormat, asked], [true, []]);
});
