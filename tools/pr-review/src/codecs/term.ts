import { z } from "zod";
import { Term } from "../domain/term.ts";
import { TermSlug } from "../generated/domain/term-slug.g.ts";
import { instanceOf } from "./domain-codecs.ts";

const BRACKETS = /^\[\[|\]\]$/gu;
const NON_ALPHANUMERIC = /[^a-z0-9]+/gu;
const EDGE_HYPHENS = /^-|-$/gu;

const slugOf = (text: TermSlug): TermSlug =>
	text
		.trim()
		.replace(BRACKETS, "")
		.toLowerCase()
		.replace(NON_ALPHANUMERIC, "-")
		.replace(EDGE_HYPHENS, "");

const SluggedTerm = z.codec(TermSlug, TermSlug, {
	decode: slugOf,
	encode: (slug: TermSlug): TermSlug => slug,
});

const TermOnly = z.codec(TermSlug, instanceOf(Term), {
	decode: (slug: TermSlug): Term => Term.of({ slug }),
	encode: (term: Term): TermSlug => Term.shapeOf(term).slug,
});

const TermCodec = SluggedTerm.pipe(TermOnly);

export { TermCodec };
