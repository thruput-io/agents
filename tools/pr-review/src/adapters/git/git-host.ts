import { mkdir } from "node:fs/promises";
import { Effect } from "effect";
import { type SimpleGitOptions, simpleGit, type TaskOptions } from "simple-git";
import { ChangeCodec } from "../../codecs/change.ts";
import type { PageText } from "../../codecs/domain-codecs.ts";
import { hostError, unknownFormat } from "../../codecs/failure-answer.ts";
import {
	cloneOptionsOf,
	diffArgsOf,
	type GitAddress,
	GitAddressCodec,
	listRemoteArgsOf,
} from "../../codecs/git-address.ts";
import {
	CheckoutSessionCodec,
	checkoutGitOptionsOf,
	type GitCheckout,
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

interface GitClient {
	readonly listRemote: (args: TaskOptions) => Promise<PageText>;
	readonly clone: (
		repoPath: GitAddress["remote"],
		localPath: GitCheckout["baseDir"],
		options: TaskOptions,
	) => Promise<PageText>;
	readonly diff: (options: TaskOptions) => Promise<PageText>;
}

type Git = (options: Partial<SimpleGitOptions>) => GitClient;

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

	private checked(address: GitAddress): Effect.Effect<PageText, HostError> {
		return Effect.tryPromise({
			try: (): Promise<PageText> =>
				this.git({}).listRemote(listRemoteArgsOf(address)),
			catch: hostError,
		});
	}

	private diffIn(
		checkout: GitCheckout,
		address: GitAddress,
	): Promise<PageText> {
		return mkdir(checkout.baseDir, { recursive: true })
			.then(
				(): Promise<PageText> =>
					this.git({}).clone(
						address.remote,
						checkout.baseDir,
						cloneOptionsOf(address),
					),
			)
			.then(
				(): Promise<PageText> =>
					this.git(checkoutGitOptionsOf(checkout)).diff(diffArgsOf(address)),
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
