import { env } from "node:process";
import { Effect } from "effect";
import { encode, hostFailure } from "../../codecs/adapters/azure-address.ts";
import type {
	Host,
	HostError,
	TargetUrl,
	UnknownFormat,
} from "../../domain/index.ts";

const AZURE_API_URL_KEY = "AZURE_DEVOPS_API_URL";

const configuredApiUrl = (): string | undefined => env[AZURE_API_URL_KEY];

const canHandleAzure = (
	url: TargetUrl,
): Effect.Effect<TargetUrl, UnknownFormat> =>
	encode(url, configuredApiUrl()).pipe(Effect.map((): TargetUrl => url));

const failHost = (): Effect.Effect<never, HostError> =>
	Effect.fail(hostFailure());

class AzureHost implements Host {
	private constructor() {
		Object.freeze(this);
	}

	static create(): AzureHost {
		return new AzureHost();
	}

	readonly canHandle = canHandleAzure;

	readonly getChange = failHost;

	readonly postReport = failHost;
}

export { AzureHost };
