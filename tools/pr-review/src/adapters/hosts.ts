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
import type { AzureToken } from "./azure/azure-token.ts";
import { GitHost } from "./git/git-host.ts";
import { localGitClient } from "./git/git-tree.ts";
import { createGitHubClient } from "./github/github-client.ts";
import { GitHubHost } from "./github/github-host.ts";
import type { GitHubToken } from "./github/github-token.ts";

const tryHost = (
	host: Host,
	url: TargetUrl,
): Effect.Effect<Host, UnknownFormat> =>
	host.canHandle(url).pipe(Effect.map((): Host => host));

class Hosts implements Host {
	private readonly implementing: readonly [Host, ...Host[]];

	private constructor(implementing: readonly [Host, ...Host[]]) {
		this.implementing = implementing;
		Object.freeze(this);
	}

	static create(githubToken: GitHubToken, azureToken: AzureToken): Hosts {
		return new Hosts([
			GitHubHost.create(createGitHubClient(githubToken)),
			AzureHost.create(createAzureClient(azureToken)),
			GitHost.create(localGitClient, process.stderr),
		]);
	}

	static over(implementing: readonly [Host, ...Host[]]): Hosts {
		return new Hosts(implementing);
	}

	canHandle(url: TargetUrl): Effect.Effect<TargetUrl, UnknownFormat> {
		return this.findHost(url).pipe(Effect.map((): TargetUrl => url));
	}

	getChange(url: TargetUrl): Effect.Effect<PackagedChange, NotReviewable> {
		return this.findHost(url).pipe(
			Effect.flatMap((host: Host) => host.getChange(url)),
		);
	}

	postReport(
		url: TargetUrl,
		verdicts: readonly Verdict[],
	): Effect.Effect<readonly Verdict[], HostError> {
		return decode(
			this.findHost(url).pipe(
				Effect.flatMap((host: Host) => host.postReport(url, verdicts)),
			),
		);
	}

	private findHost(url: TargetUrl): Effect.Effect<Host, UnknownFormat> {
		const [first, ...rest] = this.implementing;

		return rest.reduce<Effect.Effect<Host, UnknownFormat>>(
			(attempt, next: Host) =>
				attempt.pipe(Effect.catch(() => tryHost(next, url))),
			tryHost(first, url),
		);
	}
}

export { Hosts };
