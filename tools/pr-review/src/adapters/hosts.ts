import process from "node:process";
import { Effect } from "effect";
import { decode } from "../codecs/adapters/git-address.ts";
import type {
	Host,
	HostError,
	NotReviewable,
	PackagedChange,
	Review,
	Session,
	TargetUrl,
	ThreadOperation,
	UnknownFormat,
} from "../domain/index.ts";
import { AzureHost } from "./azure/azure-host.ts";
import { GitHost } from "./git/git-host.ts";
import { localGitClient } from "./git/git-tree.ts";
import { GitHubHost } from "./github/github-host.ts";
import type { AccessToken } from "./hosts-auth.ts";

interface RoutableHost {
	readonly canHandle: (
		url: TargetUrl,
	) => Effect.Effect<TargetUrl, UnknownFormat>;
	readonly getChange: (
		url: TargetUrl,
	) => Effect.Effect<PackagedChange, NotReviewable>;
	readonly postReport: (
		session: Session,
		review: Review,
	) => Effect.Effect<Review, HostError>;
	readonly applyThreadOperation: (
		operation: ThreadOperation,
		session: Session,
	) => Effect.Effect<ThreadOperation, HostError | UnknownFormat>;
}

const tryHost = (
	host: RoutableHost,
	url: TargetUrl,
): Effect.Effect<RoutableHost, UnknownFormat> =>
	host.canHandle(url).pipe(Effect.map((): RoutableHost => host));

class Hosts implements Host {
	private readonly implementing: readonly [RoutableHost, ...RoutableHost[]];

	private constructor(
		implementing: readonly [RoutableHost, ...RoutableHost[]],
	) {
		this.implementing = implementing;
		Object.freeze(this);
	}

	static create(githubToken: AccessToken, azureToken: AccessToken): Hosts {
		return new Hosts([
			GitHubHost.create(githubToken.forGitHub()),
			AzureHost.create(azureToken.forAzure()),
			GitHost.create(localGitClient, process.stderr),
		]);
	}

	static of(first: RoutableHost, second: RoutableHost): Hosts {
		return new Hosts([first, second]);
	}

	or(next: RoutableHost): Hosts {
		return new Hosts([...this.implementing, next]);
	}

	getChange(url: TargetUrl): Effect.Effect<PackagedChange, NotReviewable> {
		return this.findHost(url).pipe(
			Effect.flatMap((host: RoutableHost) => host.getChange(url)),
		);
	}

	postReport(
		session: Session,
		review: Review,
	): Effect.Effect<Review, HostError> {
		return decode(
			this.findHost(session.targetUrl()).pipe(
				Effect.flatMap((host: RoutableHost) =>
					host.postReport(session, review),
				),
			),
		);
	}

	applyThreadOperation(
		operation: ThreadOperation,
		session: Session,
	): Effect.Effect<ThreadOperation, HostError | UnknownFormat> {
		return this.findHost(session.targetUrl()).pipe(
			Effect.flatMap((host: RoutableHost) =>
				host.applyThreadOperation(operation, session),
			),
		);
	}

	private findHost(url: TargetUrl): Effect.Effect<RoutableHost, UnknownFormat> {
		const [first, ...rest] = this.implementing;

		return rest.reduce<Effect.Effect<RoutableHost, UnknownFormat>>(
			(attempt, next: RoutableHost) =>
				attempt.pipe(Effect.catch(() => tryHost(next, url))),
			tryHost(first, url),
		);
	}
}

export { Hosts };
