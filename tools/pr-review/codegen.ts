import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { codegen } from "@graphql-codegen/core";
import { plugin as typescript } from "@graphql-codegen/typescript";
import { plugin as typescriptOperations } from "@graphql-codegen/typescript-operations";
import { parse } from "graphql";

const GITHUB_GRAPHQL_SPEC =
	"https://docs.github.com/public/fpt/schema.docs.graphql";
const GITHUB_GRAPHQL_OUT = "src/generated/adapters/github/graphql.ts";
const OBJECT_ID_SCALAR = "GitObjectID";
const TEXT_SCALAR = "String";

const PULL_REQUEST_THREADS_QUERY = `query PullRequestThreads($owner: String!, $name: String!, $number: Int!) {
  viewer {
    login
  }
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      author {
        login
      }
      reviews(last: 100) {
        nodes {
          author {
            login
          }
          commit {
            oid
          }
          body
        }
      }
      reviewThreads(first: 100) {
        nodes {
          id
          isResolved
          path
          line
          originalLine
          resolvedBy {
            login
          }
          comments(first: 100) {
            nodes {
              author {
                login
              }
              body
            }
          }
        }
      }
    }
  }
}`;

const nonNull = (expr: string): string => `NonNullable<${expr}>`;
const fieldOf = (expr: string, key: string): string => `${expr}["${key}"]`;
const pullNodeType = (): string =>
	nonNull(
		fieldOf(
			nonNull(fieldOf("PullRequestThreadsQuery", "repository")),
			"pullRequest",
		),
	);
const nodeItemOf = (owner: string, key: string): string =>
	nonNull(`${nonNull(fieldOf(nonNull(fieldOf(owner, key)), "nodes"))}[number]`);

const GQL_RESPONSE = ["GitHub", "Graphql", "Response"].join("");

const scalarAliasesPlugin = {
	plugin: (): string =>
		[
			`export type GitHubText = Scalars["${TEXT_SCALAR}"]["input"];`,
			`export type GitObjectId = Scalars["${OBJECT_ID_SCALAR}"]["input"];`,
			`type PullNode = ${pullNodeType()};`,
			`type ThreadNode = ${nodeItemOf("PullNode", "reviewThreads")};`,
			"export type GitHubThreadNode = ThreadNode;",
			`export type GitHubThreadCommentNode = ${nodeItemOf("ThreadNode", "comments")};`,
			`export type ${GQL_RESPONSE} = {`,
			"  readonly data?: PullRequestThreadsQuery | null;",
			"  readonly errors?: ReadonlyArray<{ readonly message?: GitHubText }> | null;",
			"};",
			`export const PULL_REQUEST_THREADS_DOCUMENT: GitHubText = \`${PULL_REQUEST_THREADS_QUERY}\`;`,
			"export const getGitHubGraphqlUrl = (): GitHubText =>",
			'  (process.env["GITHUB_API_URL"] || "https://api.github.com") + "/graphql";',
			"export const readGitHubGraphqlResponse = async (",
			"  response: Response,",
			`): Promise<${GQL_RESPONSE}> =>`,
			`  (await response.json()) as ${GQL_RESPONSE};`,
			"",
		].join("\n"),
};

const CODEGEN_CONFIG = {
	onlyOperationTypes: true,
	enumsAsTypes: true,
	skipTypename: true,
	maybeValue: "T | null | undefined",
	scalars: Object.fromEntries([
		[OBJECT_ID_SCALAR, "string"],
		["URI", "string"],
	]),
};

const generateGitHubGraphql = async (): Promise<void> => {
	const response = await fetch(GITHUB_GRAPHQL_SPEC);
	const sdl = await response.text();
	const output = await codegen({
		filename: GITHUB_GRAPHQL_OUT,
		schema: parse(sdl),
		documents: [{ document: parse(PULL_REQUEST_THREADS_QUERY) }],
		config: CODEGEN_CONFIG,
		plugins: [
			{ typescript: {} },
			{ typescriptOperations: {} },
			{ scalarAliases: {} },
		],
		pluginMap: {
			typescript: { plugin: typescript },
			typescriptOperations: { plugin: typescriptOperations },
			scalarAliases: scalarAliasesPlugin,
		},
	});
	await mkdir(dirname(GITHUB_GRAPHQL_OUT), { recursive: true });
	await writeFile(GITHUB_GRAPHQL_OUT, output, "utf8");
};

export { generateGitHubGraphql };
