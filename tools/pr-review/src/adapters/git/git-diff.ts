import { Effect, Match } from "effect";
import parseDiff from "parse-diff";
import { decodePage, hostError } from "../../codecs/adapters/git-address.ts";
import type { HostError, Page } from "../../domain/index.ts";

const lineOf =
	(path: parseDiff.File["to"]) =>
	(change: parseDiff.Change): readonly parseDiff.Change["content"][] =>
		Match.value(change).pipe(
			Match.when({ type: "add" }, ({ ln, content }: parseDiff.AddChange) => [
				`${path}:${ln}\t${content.slice(1)}`,
			]),
			Match.when({ type: "normal" }, ({ content }: parseDiff.NormalChange) => [
				`\t${content.slice(1)}`,
			]),
			Match.when({ type: "del" }, () => []),
			Match.exhaustive,
		);

const pageOf = ({
	to,
	chunks,
}: parseDiff.File): Effect.Effect<readonly Page[], HostError> => {
	if (to === undefined) {
		return Effect.succeed([]);
	}

	const text = chunks
		.flatMap((chunk: parseDiff.Chunk) => chunk.changes)
		.flatMap(lineOf(to))
		.join("\n");

	if (text.length === 0) {
		return Effect.succeed([]);
	}

	return decodePage(text).pipe(
		Effect.map((page: Page): readonly Page[] => [page]),
		Effect.mapError(hostError),
	);
};

const pagesOf = (
	diff: Parameters<typeof parseDiff>[0],
): Effect.Effect<readonly Page[], HostError> =>
	Effect.all(parseDiff(diff).map(pageOf)).pipe(
		Effect.map((groups: readonly (readonly Page[])[]): readonly Page[] =>
			groups.flat(),
		),
	);

export { pagesOf };
