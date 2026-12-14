import slugify from "@sindresorhus/slugify";
import { Effect } from "effect";
import type { z } from "zod";
import { NotValid } from "../../domain/errors.ts";
import { Term } from "../../domain/term.ts";
import { DefineBody } from "../../generated/client/review-tool-probe.g.ts";
import type { ProbeId } from "../../generated/domain/domain.g.ts";
import { decode as decodeProbe } from "./instructions-request.ts";

const invalid = (): NotValid => NotValid;

const termSlug = (
	raw: z.output<typeof DefineBody.shape.term>,
): Effect.Effect<Term, NotValid> =>
	Effect.try({
		try: () => DefineBody.shape.term.decode(slugify(raw)),
		catch: invalid,
	}).pipe(Effect.map((slug): Term => Term.of(Symbol.for(slug))));

const decode = (
	raw: Effect.Effect<z.output<typeof DefineBody>, Error>,
): Effect.Effect<readonly [readonly [ProbeId, string], Term], NotValid> =>
	raw.pipe(
		Effect.mapError(invalid),
		Effect.flatMap((parsed: z.output<typeof DefineBody>) =>
			Effect.try({
				try: () => DefineBody.decode(parsed),
				catch: invalid,
			}),
		),
		Effect.flatMap(({ probe, term }) =>
			Effect.all([decodeProbe(Effect.succeed({ probe })), termSlug(term)]),
		),
	);

export { decode };
