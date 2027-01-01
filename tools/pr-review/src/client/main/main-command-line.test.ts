import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import type { AgentsFactory } from "../../domain/agent.ts";
import { NotValid } from "../../domain/errors.ts";
import type { AgentsProvider, ContextSelection } from "../../domain/index.ts";
import { Session } from "../../domain/session.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import type { SpawnSpec } from "../../generated/client/review-tool.g.ts";
import type { RequestedContextOutput } from "../../generated/domain/domain.g.ts";
import {
	type AgentsLocator,
	dispatchCommandOf,
	prepareCommandOf,
	statusCommandOf,
} from "./main-command-line.ts";

const spawnJson = [
	'{"template":["claude","-p","--model","<model>","<permission>"],',
	'"models":{"fast":"sonnet","reasoning":"opus"},',
	'"permissions":{"review-tool":["probe"],"repo-read":["Read"],"web":["Web"]}}',
].join("");

const prepareJson = (url: string, workdir: string): string =>
	`{"url":"${url}","workdir":"${workdir}"}`;

const dispatchJson = (session: string): string =>
	`{"session":"${session}","contextFiles":["src/caller.ts"],"spawn":${spawnJson}}`;

const workPath = "/work/s__%2Frepo%40a..b";
const workSession = Effect.runSync(Session.from(workPath));

const fakeProvider: AgentsProvider = {
	forSession: (): AgentsFactory => {
		throw new Error("unused");
	},
};

it("the arguments of prepare decode target URL and workdir", () => {
	const dir = mkdtempSync(join(tmpdir(), "cmd-prepare-"));
	const prepared = Effect.runSync(
		prepareCommandOf([prepareJson("https://host.test/change", dir)]),
	);

	assert.deepEqual(
		[prepared.targetUrl(), prepared.directory().format((p) => dirname(p))],
		[TargetUrl.of("https://host.test/change"), dir],
	);
});

const expectedSpawn: SpawnSpec = {
	template: ["claude", "-p", "--model", "<model>", "<permission>"],
	models: { fast: "sonnet", reasoning: "opus" },
	permissions: {
		"review-tool": ["probe"],
		"repo-read": ["Read"],
		web: ["Web"],
	},
};

type DispatchResult = readonly [
	Session,
	readonly Session[],
	readonly AgentsProvider[],
	readonly string[],
	readonly SpawnSpec[],
];

const collectPaths = (selection: ContextSelection, paths: string[]): void => {
	selection.deliverTo({
		acceptRequested: (req: RequestedContextOutput): void => {
			paths.push(...req.paths);
		},
	});
};

const recordingProvider = (spawns: SpawnSpec[]): AgentsLocator => ({
	providerFor: (spawn: SpawnSpec): AgentsProvider => {
		spawns.push(spawn);
		return fakeProvider;
	},
});

const runDispatch = (args: readonly string[]): DispatchResult => {
	const paths: string[] = [];
	const spawns: SpawnSpec[] = [];
	const sessions: Session[] = [];
	const providers: AgentsProvider[] = [];
	const target = {
		dispatch: (
			session: Session,
			selection: ContextSelection,
			agentsProvider: AgentsProvider,
		): Effect.Effect<Session> => {
			sessions.push(session);
			providers.push(agentsProvider);
			collectPaths(selection, paths);
			return Effect.succeed(session);
		},
	};
	const dispatched = Effect.runSync(dispatchCommandOf(args));
	const returned = Effect.runSync(
		dispatched.dispatchOn(target, recordingProvider(spawns)),
	);
	return [returned, sessions, providers, paths, spawns];
};

it("the arguments of dispatch decode session, contextFiles, and spawn", () => {
	assert.deepEqual(runDispatch([dispatchJson(workPath)]), [
		workSession,
		[workSession],
		[fakeProvider],
		["src/caller.ts"],
		[expectedSpawn],
	]);
});

const prepareFailure = (args: readonly string[]): readonly [string, string] => {
	const refused = Effect.runSync(Effect.flip(prepareCommandOf(args)));
	return [
		refused.match({
			notValid: (): string => "notValid",
			workdirFailed: (): string => "workdirFailed",
		}),
		refused.onCause({
			present: (err: Error): string => err.message,
			absent: (): string => "",
		}),
	];
};

it("prepare and dispatch fail with notValid carrying prettified Zod and JSON diagnostic details", () => {
	const [badKind, badMsg] = prepareFailure(["one"]);
	const [urlKind, urlMsg] = prepareFailure([prepareJson("", "/work")]);
	const badDispatchPayload = [
		'{"session":"/work/s__%2Frepo%40a..b",',
		'"contextFiles":["../escape.ts"],',
		'"spawn":{"template":[""],"models":{"fast":"s","reasoning":"o"},',
		'"permissions":{"review-tool":[],"repo-read":[],"web":[]}}}',
	].join("");
	const badDispatch = Effect.runSync(
		Effect.flip(dispatchCommandOf([badDispatchPayload])),
	);

	assert.deepEqual(
		[
			badKind,
			badMsg,
			urlKind,
			urlMsg,
			badDispatch.match({ notValid: (): string => "notValid" }),
		],
		[
			"notValid",
			"Unexpected token 'o', \"one\" is not valid JSON",
			"notValid",
			"✖ Too small: expected string to have >=1 characters\n  → at url",
			"notValid",
		],
	);
});

it("the session given to status leads to where its review is kept", () => {
	assert.deepEqual(Effect.runSync(statusCommandOf([workPath])), workSession);
});

it("a session that cannot be read is not valid", () => {
	const refused = Effect.runSync(Effect.flip(statusCommandOf(["none"])));

	assert.equal(refused, NotValid);
});
