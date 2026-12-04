import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { Effect } from "effect";
import type { SimpleGit, SimpleGitOptions, TaskOptions } from "simple-git";
import { Change } from "../../domain/change.ts";
import { createdDirCodec } from "../../domain/created-dir.ts";
import { HostError } from "../../domain/host-error.ts";
import { NotValid } from "../../domain/not-valid.ts";
import { type Page, pageCodec } from "../../domain/page.ts";
import { Session } from "../../domain/session.ts";
import { type TargetUrl, targetUrlCodec } from "../../domain/target-url.ts";
import { UnknownFormat } from "../../domain/unknown-format.ts";
import { type Workdir, workdirCodec } from "../../domain/workdir.ts";
import { WorkdirFailed } from "../../domain/workdir-failed.ts";

const RANGE = /^(?<remote>.+)@(?<base>[^.]+(?:\.[^.]+)*)\.\.(?<head>[^.].*)$/u;

const unknownFormat = (): UnknownFormat => UnknownFormat.create();
const hostError = (): HostError => HostError.create();
const workdirFailed = (): WorkdirFailed => WorkdirFailed.create();

const parsedRange = (
	url: TargetUrl,
): Effect.Effect<
	readonly [
		Parameters<SimpleGit["clone"]>[0],
		Parameters<SimpleGit["clone"]>[0],
		Parameters<SimpleGit["clone"]>[0],
	],
	UnknownFormat
> =>
	targetUrlCodec.encode(url).pipe(
		Effect.mapError(unknownFormat),
		Effect.flatMap((raw: string) =>
			Effect.fromNullishOr(RANGE.exec(raw)?.groups).pipe(
				Effect.mapError(unknownFormat),
			),
		),
		Effect.flatMap((groups: Record<string, string | undefined>) => {
			const { remote, base, head } = groups;

			if (remote === undefined || base === undefined || head === undefined) {
				return Effect.fail(unknownFormat());
			}

			return Effect.succeed([remote, base, head] as const);
		}),
	);

const encodeGitRemoteArgs = (
	url: TargetUrl,
): Effect.Effect<TaskOptions, UnknownFormat> =>
	parsedRange(url).pipe(
		Effect.map(([remote, base, head]): TaskOptions => [remote, base, head]),
	);

const encodeGitCloneArgs = (
	url: TargetUrl,
): Effect.Effect<
	readonly [Parameters<SimpleGit["clone"]>[0], TaskOptions],
	UnknownFormat
> =>
	parsedRange(url).pipe(
		Effect.map(
			([remote, , head]): readonly [
				Parameters<SimpleGit["clone"]>[0],
				TaskOptions,
			] => [remote, ["--branch", head]],
		),
	);

const encodeGitDiffArgs = (
	url: TargetUrl,
): Effect.Effect<TaskOptions, UnknownFormat> =>
	parsedRange(url).pipe(
		Effect.map(
			([, base, head]): TaskOptions => [`origin/${base}...origin/${head}`],
		),
	);

const decodeWorkdirSession = (
	workdir: Workdir,
): Effect.Effect<Session, WorkdirFailed> =>
	workdirCodec.encode(workdir).pipe(
		Effect.map(
			(baseDir: string): Session =>
				Session.in(createdDirCodec.decode(join(baseDir, randomUUID()))),
		),
		Effect.mapError(workdirFailed),
	);

const encodeCheckoutOptions = (
	session: Session,
): Effect.Effect<Partial<SimpleGitOptions>, WorkdirFailed> =>
	createdDirCodec.encode(Session.directoryOf(session)).pipe(
		Effect.map(
			(directory: string): Partial<SimpleGitOptions> => ({
				baseDir: join(directory, "repo"),
			}),
		),
		Effect.mapError(workdirFailed),
	);

const decodePage = (raw: string): Effect.Effect<Page, NotValid> => {
	if (raw.length === 0) {
		return Effect.fail(NotValid.create());
	}

	return Effect.succeed(pageCodec.decode(raw));
};

const decodeChange = (
	url: TargetUrl,
	session: Session,
	pages: readonly Page[],
): Change => Change.of(url, session, pages);

export {
	decodeChange,
	decodePage,
	decodeWorkdirSession,
	encodeCheckoutOptions,
	encodeGitCloneArgs,
	encodeGitDiffArgs,
	encodeGitRemoteArgs,
	hostError,
	workdirFailed,
};
