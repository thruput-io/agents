import { Term } from "../domain/term.ts";
import { TermSlug } from "../generated/domain/term-slug.g.ts";

const BRACKETS = /^\[\[|\]\]$/gu;
const NON_ALPHANUMERIC = /[^a-z0-9]+/gu;
const EDGE_HYPHENS = /^-+|-+$/gu;

const slugOf = (text: TermSlug): TermSlug =>
	text
		.trim()
		.replace(BRACKETS, "")
		.toLowerCase()
		.replace(NON_ALPHANUMERIC, "-")
		.replace(EDGE_HYPHENS, "");

const decodeTerm = (raw: TermSlug): Term =>
	Term.of({ slug: TermSlug.decode(slugOf(TermSlug.decode(raw))) });

export { decodeTerm };
