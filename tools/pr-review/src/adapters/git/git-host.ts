import { Effect } from "effect";
import type { Change } from "../../domain/change.ts";
import type { HandledUrl, Host } from "../../domain/host.ts";
import { HostError } from "../../domain/host-error.ts";
import type { Session } from "../../domain/session.ts";
import type { TargetUrl } from "../../domain/target-url.ts";
import type { UnknownFormat } from "../../domain/unknown-format.ts";
import type { GitAddress } from "../../generated/perimeters/git-address.g.ts";
import { changeOf } from "../../perimeters/change.ts";
import { addressOf, repositoryOf } from "./git-address.ts";
import { pagesOf } from "./git-diff.ts";

type Git = (gitArguments: readonly string[]) => Promise<string>;
type Asked = (
	gitArguments: readonly string[],
) => Effect.Effect<string, HostError>;

const askedOver =
	(git: Git): Asked =>
	(gitArguments: readonly string[]): Effect.Effect<string, HostError> =>
		Effect.tryPromise({
			try: (): Promise<string> => git(gitArguments),
			catch: (): HostError => HostError.create(),
		});

const cloneOf = (remote: string, workdir: Session): readonly string[] => [
	"clone",
	"--quiet",
	"--bare",
	remote,
	repositoryOf(workdir),
];

const diffOf = (workdir: Session, range: string): readonly string[] => [
	"-C",
	repositoryOf(workdir),
	"diff",
	"--unified=3",
	range,
];

const handledOver =
	(asked: Asked, url: TargetUrl) =>
	({ remote, base, head }: GitAddress): HandledUrl => ({
		getChange: (workdir: Session): Effect.Effect<Change, HostError> =>
			asked(cloneOf(remote, workdir)).pipe(
				Effect.flatMap(
					(): Effect.Effect<string, HostError> =>
						asked(diffOf(workdir, `${base}...${head}`)),
				),
				Effect.map((diff: string): Change => changeOf(url, pagesOf(diff))),
			),
	});

const gitHostOver = (git: Git): Pick<Host, "canHandle"> => {
	const asked = askedOver(git);

	return {
		canHandle: (url: TargetUrl): Effect.Effect<HandledUrl, UnknownFormat> =>
			addressOf(url).pipe(Effect.map(handledOver(asked, url))),
	};
};

export type { Git };
export { gitHostOver };
