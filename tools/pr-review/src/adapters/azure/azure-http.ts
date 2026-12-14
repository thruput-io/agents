import { Buffer } from "node:buffer";
import { env } from "node:process";
import { Effect } from "effect";
import { hostFailure } from "../../codecs/adapters/azure-change.ts";
import type { HostError } from "../../domain/index.ts";

type Fetcher = typeof globalThis.fetch;

const ADO_PAT_KEY = "AZURE_DEVOPS_EXT_PAT";
const HTTP_NON_AUTHORITATIVE = 203;

const headersFor = (): Record<string, string> => {
	const base: Record<string, string> = {
		accept: "application/json",
		"user-agent": "thruput-review-tool",
	};
	const pat = env[ADO_PAT_KEY];

	if (pat !== undefined && pat.length > 0) {
		const encoded = Buffer.from(`:${pat}`).toString("base64");
		return { ...base, authorization: `Basic ${encoded}` };
	}

	return base;
};

const requestOk = (
	fetcher: Fetcher,
	url: URL,
	init: RequestInit,
): Effect.Effect<Response, HostError> =>
	Effect.tryPromise({ try: () => fetcher(url, init), catch: hostFailure }).pipe(
		Effect.filterOrFail(
			(res) => res.ok && res.status !== HTTP_NON_AUTHORITATIVE,
			hostFailure,
		),
	);

const readJson = <T>(
	res: Response,
	decode: (text: string) => T,
): Effect.Effect<T, HostError> =>
	Effect.tryPromise({
		try: async () => decode(await res.text()),
		catch: hostFailure,
	});

export type { Fetcher };
export { headersFor, readJson, requestOk };
