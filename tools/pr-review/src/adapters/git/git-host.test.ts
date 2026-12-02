import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import type { SimpleGitOptions, TaskOptions } from "simple-git";
import { TargetUrlCodec } from "../../codecs/domain-codecs.ts";
import { CheckoutSessionCodec } from "../../codecs/session.ts";
import { Change } from "../../domain/change.ts";
import type { NotReviewable } from "../../domain/host.ts";
import { HostError } from "../../domain/host-error.ts";
import type { PackagedChange } from "../../domain/packaged-change.ts";
import type { TargetUrl } from "../../domain/target-url.ts";
import { UnknownFormat } from "../../domain/unknown-format.ts";
import { Workdir } from "../../domain/workdir.ts";
import { GitHost } from "./git-host.ts";

type Options = Partial<SimpleGitOptions>;
type Recorded = readonly (Options | TaskOptions | string)[];

interface GitRepo {
	readonly listRemote: (args: TaskOptions) => Promise<string>;
	readonly clone: (
		repoPath: string,
		localPath: string,
		options: TaskOptions,
	) => Promise<string>;
	readonly diff: (options: TaskOptions) => Promise<string>;
}

type Git = (options: Options) => GitRepo;

const remote = "https://host.test/change.git";
const url: TargetUrl = TargetUrlCodec.decode(`${remote}@main..feature`);
const emptyWorkdir = (): Workdir =>
	Workdir.of({ path: mkdtempSync(join(tmpdir(), "unit-git-")) });

const getChange = (
	git: Git,
	given: TargetUrl,
): Effect.Effect<PackagedChange, NotReviewable> =>
	GitHost.over(git)
		.canHandle(given)
		.pipe(Effect.flatMap((handled) => handled.getChange()));

const recordingGit = (asked: Recorded[]): Git => {
	const record = (call: Recorded): Promise<string> => {
		asked.push(call);

		return Promise.resolve("");
	};

	return (options: Options): GitRepo => ({
		listRemote: (args: TaskOptions): Promise<string> => record([args]),
		clone: (
			repoPath: string,
			localPath: string,
			cloneOptions: TaskOptions,
		): Promise<string> => record([repoPath, localPath, cloneOptions]),
		diff: (args: TaskOptions): Promise<string> => record([options, args]),
	});
};

it("get change checks the remote and unpacking clones into the repo directory and takes the diff", async () => {
	const asked: Recorded[] = [];
	const change = await Effect.runPromise(
		getChange(recordingGit(asked), url).pipe(
			Effect.flatMap((packaged) => packaged.unpackTo(emptyWorkdir())),
		),
	);
	const { directory } = CheckoutSessionCodec.encode(change.inSession());

	assert.deepEqual(asked, [
		[[remote, "main", "feature"]],
		[remote, directory, ["--branch", "feature"]],
		[{ baseDir: directory }, ["origin/main...origin/feature"]],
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
	const failing: Git = (options: Options): GitRepo => ({
		...recordingGit([])(options),
		listRemote: (): Promise<string> => Promise.reject(new Error("no remote")),
	});
	const failed = await Effect.runPromise(Effect.flip(getChange(failing, url)));

	assert.equal(failed instanceof HostError, true);
});

it("can handle does not ask git about an address of an unknown format", async () => {
	const asked: Recorded[] = [];
	const failed = await Effect.runPromise(
		Effect.flip(
			getChange(
				recordingGit(asked),
				TargetUrlCodec.decode("https://host.test/change"),
			),
		),
	);

	assert.deepEqual([failed instanceof UnknownFormat, asked], [true, []]);
});
