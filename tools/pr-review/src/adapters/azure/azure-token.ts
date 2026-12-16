import { Buffer } from "node:buffer";

class AzureToken {
	private readonly headers: Readonly<Record<string, string>>;

	private constructor(headers: Readonly<Record<string, string>>) {
		this.headers = Object.freeze({ ...headers });
		Object.freeze(this);
	}

	static from(raw: string): AzureToken {
		const base: Record<string, string> = {
			accept: "application/json",
			"user-agent": "thruput-review-tool",
		};
		if (raw.length > 0) {
			const encoded = Buffer.from(`:${raw}`).toString("base64");
			return new AzureToken({ ...base, authorization: `Basic ${encoded}` });
		}
		return new AzureToken(base);
	}

	requestInit(): RequestInit {
		return { headers: { ...this.headers } };
	}
}

export { AzureToken };
