import slugify from "@sindresorhus/slugify";
import { Effect } from "effect";
import type { z } from "zod";
import { NotValid } from "../../domain/not-valid.ts";
import { type Probe, probeCodec } from "../../domain/probe.ts";
import { Term } from "../../domain/term.ts";
import { DefineBody } from "../../generated/client/review-tool-probe.g.ts";

const invalid = (): NotValid => NotValid.create();

const decodeTermSlug = (
	raw: z.output<typeof DefineBody.shape.term>,
): Effect.Effect<Term, NotValid> =>
	Effect.try({
		try: () => DefineBody.shape.term.decode(slugify(raw)),
		catch: invalid,
	}).pipe(Effect.map((slug): Term => Term.of(Symbol.for(slug))));

const decodeDefineRequest = (
	raw: z.output<typeof DefineBody>,
): Effect.Effect<{ readonly probe: Probe; readonly term: Term }, NotValid> => {
	const { probe, term } = DefineBody.decode(raw);

	return decodeTermSlug(term).pipe(
		Effect.map((decoded: Term) => ({
			probe: probeCodec.decode(probe),
			term: decoded,
		})),
	);
};

export { decodeDefineRequest, decodeTermSlug };
