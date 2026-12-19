import process from "node:process";
import { Effect } from "effect";
import { decode } from "../codecs/adapters/git-address.ts";
import type {
	Host,
	HostError,
	NotReviewable,
	PackagedChange,
	TargetUrl,
	UnknownFormat,
	Verdict,
} from "../domain/index.ts";
import { createAzureClient } from "./azure/azure-client.ts";
import { AzureHost } from "./azure/azure-host.ts";
import { GitHost } from "./git/git-host.ts";
import { localGitClient } from "./git/git-tree.ts";
import { createGitHubClient } from "./github/github-client.ts";
import { GitHubHost } from "./github/github-host.ts";
import type { AccessToken } from "./hosts-auth.ts";

interface RoutableHost extends Host {
	canHandle: (url: TargetUrl) => Effect.Effect<TargetUrl, UnknownFormat>;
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
			GitHubHost.create(createGitHubClient(githubToken.forGitHub())),
			AzureHost.create(createAzureClient(azureToken.forAzure())),
			GitHost.create(localGitClient, process.stderr),
		]);
	}

	static over(implementing: readonly [RoutableHost, ...RoutableHost[]]): Hosts {
		return new Hosts(implementing);
	}

	getChange(url: TargetUrl): Effect.Effect<PackagedChange, NotReviewable> {
		return this.findHost(url).pipe(
			Effect.flatMap((host: RoutableHost) => host.getChange(url)),
		);
	}

	postReport(
		url: TargetUrl,
		verdicts: readonly Verdict[],
	): Effect.Effect<readonly Verdict[], HostError> {
		return decode(
			this.findHost(url).pipe(
				Effect.flatMap((host: RoutableHost) => host.postReport(url, verdicts)),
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
