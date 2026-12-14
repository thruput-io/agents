import { Buffer } from "node:buffer";
import { env } from "node:process";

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

const ensureOk = (response: Response): Response => {
	if (!response.ok || response.status === HTTP_NON_AUTHORITATIVE) {
		throw new Error(`Azure DevOps HTTP ${response.status}`);
	}

	return response;
};

export type { Fetcher };
export { ensureOk, headersFor };
