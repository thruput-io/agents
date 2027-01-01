import { Effect } from "effect";
import { decode as decodeReview } from "../../codecs/adapters/github-review.ts";
import type { HostError } from "../../domain/index.ts";
import {
	type GitHubGraphqlResponse,
	type GitHubText,
	type GitObjectId,
	getGitHubGraphqlUrl,
	PULL_REQUEST_THREADS_DOCUMENT,
	type PullRequestThreadsQuery,
	type PullRequestThreadsQueryVariables,
	readGitHubGraphqlResponse,
} from "../../generated/adapters/github/graphql.ts";

class GitHubGraphql {
	private readonly init: RequestInit;

	private constructor(init: RequestInit) {
		this.init = init;
		Object.freeze(this);
	}

	static create(init: RequestInit): GitHubGraphql {
		return new GitHubGraphql(init);
	}

	static priorHeadSha(
		query: PullRequestThreadsQuery,
	): Effect.Effect<GitObjectId, Error> {
		const reviews = query.repository?.pullRequest?.reviews?.nodes;
		if (!reviews) {
			return Effect.fail(new Error("No prior review"));
		}
		let latest: Effect.Effect<GitObjectId, Error> = Effect.fail(
			new Error("No prior review"),
		);
		for (const review of reviews) {
			const oid = review?.commit?.oid;
			if (
				review?.author?.login === query.viewer.login &&
				oid &&
				oid.length > 0
			) {
				latest = Effect.succeed(oid);
			}
		}
		return latest;
	}

	private static readJson(
		response: Response,
	): Effect.Effect<GitHubGraphqlResponse, Error> {
		const httpOk = 200;
		if (response.status !== httpOk) {
			return Effect.fail(new Error(`GitHub GraphQL HTTP ${response.status}`));
		}
		return Effect.tryPromise(() => readGitHubGraphqlResponse(response));
	}

	private static unwrapData(
		payload: GitHubGraphqlResponse,
	): Effect.Effect<PullRequestThreadsQuery, Error> {
		const { data, errors } = payload;
		if (Array.isArray(errors) && errors.length > 0) {
			const parts = errors.map((e) => e.message).filter(Boolean);
			return Effect.fail(new Error(parts.join("; ")));
		}
		if (!data) {
			return Effect.fail(new Error("GitHub GraphQL response missing data"));
		}
		return Effect.succeed(data);
	}

	private buildInit(body: GitHubText): RequestInit {
		const headers = new Headers(this.init.headers);
		headers.set("content-type", "application/json");
		return { ...this.init, method: "POST", headers, body };
	}

	private postQuery(
		variables: PullRequestThreadsQueryVariables,
	): Effect.Effect<PullRequestThreadsQuery, Error> {
		return Effect.tryPromise(async () => {
			const body = await Response.json({
				query: PULL_REQUEST_THREADS_DOCUMENT,
				variables,
			}).text();
			return fetch(getGitHubGraphqlUrl(), this.buildInit(body));
		}).pipe(
			Effect.flatMap((response) => GitHubGraphql.readJson(response)),
			Effect.flatMap((payload) => GitHubGraphql.unwrapData(payload)),
		);
	}

	fetchThreads(
		variables: PullRequestThreadsQueryVariables,
	): Effect.Effect<PullRequestThreadsQuery, HostError> {
		return decodeReview.adoptThreads(this.postQuery(variables));
	}
}

Object.freeze(GitHubGraphql);

export { GitHubGraphql };
