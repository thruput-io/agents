import { Match } from "effect";
import parseDiff from "parse-diff";
import { PageCodec, type PageText } from "../../codecs/domain-codecs.ts";
import type { Page } from "../../domain/page.ts";

const lineOf =
	(path: PageText) =>
	(change: parseDiff.Change): readonly PageText[] =>
		Match.value(change).pipe(
			Match.when(
				{ type: "add" },
				({ ln, content }: parseDiff.AddChange): readonly PageText[] => [
					`${path}:${ln}\t${content.slice(1)}`,
				],
			),
			Match.when(
				{ type: "normal" },
				({ content }: parseDiff.NormalChange): readonly PageText[] => [
					`\t${content.slice(1)}`,
				],
			),
			Match.when({ type: "del" }, (): readonly PageText[] => []),
			Match.exhaustive,
		);

const pageTextOf = ({ to, chunks }: parseDiff.File): readonly PageText[] => {
	if (to === undefined) {
		return [];
	}

	return [
		chunks
			.flatMap((chunk: parseDiff.Chunk): readonly PageText[] =>
				chunk.changes.flatMap(lineOf(to)),
			)
			.join("\n"),
	];
};

const pagesOf = (diff: PageText): readonly Page[] =>
	parseDiff(diff)
		.filter(({ deleted }: parseDiff.File) => !deleted)
		.flatMap(pageTextOf)
		.filter((text: PageText) => text.length > 0)
		.map((text: PageText): Page => PageCodec.decode(text));

export { pagesOf };
