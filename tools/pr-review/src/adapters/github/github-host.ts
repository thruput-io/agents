import { env } from "node:process";
import { Effect } from "effect";
import { encode, hostFailure } from "../../codecs/adapters/github-address.ts";
import type {
	Host,
	HostError,
	TargetUrl,
	UnknownFormat,
} from "../../domain/index.ts";

const GITHUB_API_URL_KEY = "GITHUB_API_URL";

const configuredApiUrl = (): string | undefined => env[GITHUB_API_URL_KEY];

const canHandleGitHub = (
	url: TargetUrl,
): Effect.Effect<TargetUrl, UnknownFormat> =>
	encode(url, configuredApiUrl()).pipe(Effect.map((): TargetUrl => url));

const failHost = (): Effect.Effect<never, HostError> =>
	Effect.fail(hostFailure());

class GitHubHost implements Host {
	private constructor() {
		Object.freeze(this);
	}

	static create(): GitHubHost {
		return new GitHubHost();
	}

	readonly canHandle = canHandleGitHub;

	readonly getChange = failHost;

	readonly postReport = failHost;
}

export { GitHubHost };
