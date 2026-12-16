class GitHubToken {
	private readonly headers: Readonly<Record<string, string>>;

	private constructor(headers: Readonly<Record<string, string>>) {
		this.headers = Object.freeze({ ...headers });
		Object.freeze(this);
	}

	static from(raw: string): GitHubToken {
		const base: Record<string, string> = {
			accept: "application/vnd.github+json",
			"x-github-api-version": "2022-11-28",
			"user-agent": "thruput-review-tool",
		};
		if (raw.length > 0) {
			return new GitHubToken({ ...base, authorization: `Bearer ${raw}` });
		}
		return new GitHubToken(base);
	}

	requestInit(): RequestInit {
		return { headers: { ...this.headers } };
	}
}

export { GitHubToken };
