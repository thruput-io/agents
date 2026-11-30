import { join } from "node:path";
import { Effect } from "effect";
import type { Session } from "../../domain/session.ts";
import type { TargetUrl } from "../../domain/target-url.ts";
import { UnknownFormat } from "../../domain/unknown-format.ts";
import { GitAddress } from "../../generated/perimeters/git-address.g.ts";
import { checkoutOf } from "../../perimeters/session.ts";
import { TargetUrlCodec } from "../../perimeters/values.ts";

type Groups = Readonly<Record<string, string>> | undefined;

const RANGE = /^(?<remote>.+)@(?<base>[^.]+(?:\.[^.]+)*)\.\.(?<head>[^.].*)$/u;

const addressIn = (groups: Groups): Effect.Effect<GitAddress, UnknownFormat> =>
	Effect.fromNullishOr(GitAddress.safeParse(groups).data).pipe(
		Effect.mapError((): UnknownFormat => UnknownFormat.create()),
	);

const addressOf = (url: TargetUrl): Effect.Effect<GitAddress, UnknownFormat> =>
	addressIn(RANGE.exec(TargetUrlCodec.encode(url))?.groups);

const repositoryOf = (workdir: Session): string =>
	join(checkoutOf(workdir).directory, "repository.git");

export { addressOf, repositoryOf };
