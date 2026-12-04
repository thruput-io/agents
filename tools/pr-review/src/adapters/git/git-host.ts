import { mkdir } from "node:fs/promises";
import { Effect } from "effect";
import {
	type SimpleGit,
	type SimpleGitOptions,
	simpleGit,
	type TaskOptions,
} from "simple-git";
import {
	decodeChange,
	decodeWorkdirSession,
	encodeCheckoutOptions,
	encodeGitCloneArgs,
	encodeGitDiffArgs,
	encodeGitRemoteArgs,
	hostError,
	workdirFailed,
} from "../../codecs/adapters/git-address.ts";
import type {
	Change,
	HandledUrl,
	Host,
	HostError,
	Outcome,
	PackagedChange,
	Page,
	Poster,
	Session,
	TargetUrl,
	UnknownFormat,
	Workdir,
	WorkdirFailed,
} from "../../domain/index.ts";
import { pagesOf } from "./git-diff.ts";

class GitHost implements Host {
	private readonly git: (options: Partial<SimpleGitOptions>) => SimpleGit;
	private readonly poster: Poster;

	private constructor(
		git: (options: Partial<SimpleGitOptions>) => SimpleGit,
		poster: Poster,
	) {
		this.git = git;
		this.poster = poster;
		Object.freeze(this);
	}

	static create(poster: Poster): GitHost {
		return new GitHost(simpleGit, poster);
	}

	static over(
		git: (options: Partial<SimpleGitOptions>) => SimpleGit,
		poster: Poster,
	): GitHost {
		return new GitHost(git, poster);
	}

	canHandle(url: TargetUrl): Effect.Effect<HandledUrl, UnknownFormat> {
		return Effect.all({
			remoteArgs: encodeGitRemoteArgs(url),
			cloneArgs: encodeGitCloneArgs(url),
			diffArgs: encodeGitDiffArgs(url),
		}).pipe(
			Effect.map(
				({ remoteArgs, cloneArgs, diffArgs }): HandledUrl =>
					this.handled(url, remoteArgs, [cloneArgs, diffArgs]),
			),
		);
	}

	postReport(
		url: TargetUrl,
		outcome: Outcome,
	): Effect.Effect<Outcome, HostError> {
		return this.poster.postReport(url, outcome);
	}

	private handled(
		url: TargetUrl,
		remoteArgs: TaskOptions,
		checkoutArgs: readonly [
			readonly [Parameters<SimpleGit["clone"]>[0], TaskOptions],
			TaskOptions,
		],
	): HandledUrl {
		return {
			getChange: (): Effect.Effect<PackagedChange, HostError> =>
				Effect.tryPromise({
					try: () => this.git({}).listRemote(remoteArgs),
					catch: hostError,
				}).pipe(
					Effect.map((): PackagedChange => this.packaged(url, checkoutArgs)),
				),
		};
	}

	private diffIn(
		options: Partial<SimpleGitOptions>,
		checkoutArgs: readonly [
			readonly [Parameters<SimpleGit["clone"]>[0], TaskOptions],
			TaskOptions,
		],
	): Effect.Effect<
		Awaited<ReturnType<SimpleGit["diff"]>>,
		HostError | WorkdirFailed
	> {
		const [[repoPath, cloneOptions], diffArgs] = checkoutArgs;

		return Effect.fromNullishOr(options.baseDir).pipe(
			Effect.mapError(workdirFailed),
			Effect.flatMap((baseDir: string) =>
				Effect.tryPromise({
					try: () => mkdir(baseDir, { recursive: true }),
					catch: workdirFailed,
				}).pipe(
					Effect.flatMap(() =>
						Effect.tryPromise({
							try: () => this.git({}).clone(repoPath, baseDir, cloneOptions),
							catch: hostError,
						}),
					),
				),
			),
			Effect.flatMap(() =>
				Effect.tryPromise({
					try: () => this.git(options).diff(diffArgs),
					catch: hostError,
				}),
			),
		);
	}

	private packaged(
		url: TargetUrl,
		checkoutArgs: readonly [
			readonly [Parameters<SimpleGit["clone"]>[0], TaskOptions],
			TaskOptions,
		],
	): PackagedChange {
		return {
			unpackTo: (
				workdir: Workdir,
			): Effect.Effect<Change, HostError | WorkdirFailed> =>
				decodeWorkdirSession(workdir).pipe(
					Effect.flatMap((session: Session) =>
						encodeCheckoutOptions(session).pipe(
							Effect.flatMap((options: Partial<SimpleGitOptions>) =>
								this.diffIn(options, checkoutArgs),
							),
							Effect.flatMap(pagesOf),
							Effect.map(
								(pages: readonly Page[]): Change =>
									decodeChange(url, session, pages),
							),
						),
					),
				),
		};
	}
}

export { GitHost };
