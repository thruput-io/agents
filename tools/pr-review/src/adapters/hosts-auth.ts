import { Buffer } from "node:buffer";

const USER_AGENT = "thruput-review-tool";

class AccessToken {
	private readonly raw: string;

	private constructor(raw: string) {
		this.raw = raw;
		Object.freeze(this);
	}

	static from(raw: string): AccessToken {
		return new AccessToken(raw);
	}

	forGitHub(): RequestInit {
		const headers = new Headers({
			accept: "application/vnd.github+json",
			"x-github-api-version": "2022-11-28",
			"user-agent": USER_AGENT,
		});
		if (this.raw.length > 0) {
			headers.set("authorization", `Bearer ${this.raw}`);
		}
		return { headers };
	}

	forAzure(): RequestInit {
		const headers = new Headers({
			accept: "application/json",
			"user-agent": USER_AGENT,
		});
		if (this.raw.length > 0) {
			const encoded = Buffer.from(`:${this.raw}`).toString("base64");
			headers.set("authorization", `Basic ${encoded}`);
		}
		return { headers };
	}
}

export { AccessToken };
