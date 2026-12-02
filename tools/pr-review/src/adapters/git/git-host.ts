import { mkdir } from "node:fs/promises";
import { Effect } from "effect";
import { type SimpleGitOptions, simpleGit, type TaskOptions } from "simple-git";
import { ChangeCodec } from "../../codecs/change.ts";
import type { PageText } from "../../codecs/domain-codecs.ts";
import { hostError, unknownFormat } from "../../codecs/failure-answer.ts";
import {
	type GitAddress,
	GitAddressCodec,
	type GitRemote,
} from "../../codecs/git-address.ts";
import {
	CheckoutSessionCodec,
	type GitCheckout,
	type WorkdirPath,
	WorkdirSessionCodec,
} from "../../codecs/session.ts";
import type { Change } from "../../domain/change.ts";
import type { HandledUrl, Host } from "../../domain/host.ts";
import type { HostError } from "../../domain/host-error.ts";
import type { PackagedChange } from "../../domain/packaged-change.ts";
import type { TargetUrl } from "../../domain/target-url.ts";
import type { UnknownFormat } from "../../domain/unknown-format.ts";
import type { Workdir } from "../../domain/workdir.ts";
import { pagesOf } from "./git-diff.ts";

interface GitRepo {
	readonly listRemote: (args: TaskOptions) => Promise<PageText>;
	readonly clone: (
		repoPath: GitRemote,
		localPath: WorkdirPath,
		options: TaskOptions,
	) => Promise<PageText>;
	readonly diff: (options: TaskOptions) => Promise<PageText>;
}

type Git = (options: Partial<SimpleGitOptions>) => GitRepo;

class GitHost implements Pick<Host, "canHandle"> {
	private readonly git: Git;

	private constructor(git: Git) {
		this.git = git;
		Object.freeze(this);
	}

	static create(): GitHost {
		return new GitHost(simpleGit);
	}

	static over(git: Git): GitHost {
		return new GitHost(git);
	}

	canHandle(url: TargetUrl): Effect.Effect<HandledUrl, UnknownFormat> {
		return Effect.try({
			try: (): GitAddress => GitAddressCodec.encode(url),
			catch: unknownFormat,
		}).pipe(
			Effect.map(
				(address: GitAddress): HandledUrl => this.handled(url, address),
			),
		);
	}

	private handled(url: TargetUrl, address: GitAddress): HandledUrl {
		return {
			getChange: (): Effect.Effect<PackagedChange, HostError> =>
				this.checked(address).pipe(
					Effect.map((): PackagedChange => this.packaged(url, address)),
				),
		};
	}

	private checked({
		remote,
		base,
		head,
	}: GitAddress): Effect.Effect<PageText, HostError> {
		return Effect.tryPromise({
			try: (): Promise<PageText> =>
				this.git({}).listRemote([remote, base, head]),
			catch: hostError,
		});
	}

	private diffIn(
		{ directory }: GitCheckout,
		{ remote, base, head }: GitAddress,
	): Promise<PageText> {
		return mkdir(directory, { recursive: true })
			.then(
				(): Promise<PageText> =>
					this.git({}).clone(remote, directory, ["--branch", head]),
			)
			.then(
				(): Promise<PageText> =>
					this.git({ baseDir: directory }).diff([
						`origin/${base}...origin/${head}`,
					]),
			);
	}

	private packaged(url: TargetUrl, address: GitAddress): PackagedChange {
		return {
			unpackTo: (workdir: Workdir): Effect.Effect<Change> => {
				const session = WorkdirSessionCodec.decode(workdir);

				return Effect.promise(
					(): Promise<Change> =>
						this.diffIn(CheckoutSessionCodec.encode(session), address).then(
							(diff: PageText): Change =>
								ChangeCodec.decode({
									url,
									session,
									pages: pagesOf(diff),
								}),
						),
				);
			},
		};
	}
}

export { GitHost };
