import { Governance } from "../domain/governance.ts";
import { ProbeCatalog } from "../domain/probes.ts";
import type { GovernanceEntry } from "../domain/term.ts";
import { Definitions } from "../generated/domain/definitions.g.ts";
import {
	Axioms,
	Principles,
	ProbesFile,
	Rationales,
	Rules,
	Standards,
	Taxonomy,
	Values,
} from "../generated/domain/domain.g.ts";
import { readType } from "./persistance.ts";

const readExtras = async (root: URL): Promise<readonly GovernanceEntry[]> => {
	const [
		principles,
		rationales,
		axioms,
		values,
		standards,
		definitions,
		taxonomy,
	] = await Promise.all([
		readType(new URL("rules/Principles.yaml", root), Principles),
		readType(new URL("rules/Rationales.yaml", root), Rationales),
		readType(new URL("rules/Axioms.yaml", root), Axioms),
		readType(new URL("rules/Values.yaml", root), Values),
		readType(new URL("rules/Standards.yaml", root), Standards),
		readType(new URL("rules/Definitions.yaml", root), Definitions),
		readType(new URL("rules/CodingPyramid.yaml", root), Taxonomy),
	]);
	return [
		...principles.principles,
		...rationales.rationales,
		...axioms.axioms,
		...values.values,
		...standards.standards,
		...definitions.definitions,
		...taxonomy.levels,
	];
};

const loadGovernance = async (
	root: URL = new URL("../../", import.meta.url),
): Promise<Governance> => {
	const [rules, probes, extras] = await Promise.all([
		readType(new URL("rules/Rules.yaml", root), Rules),
		readType(new URL("probes/probes.yaml", root), ProbesFile),
		readExtras(root),
	]);
	return Governance.of(rules, ProbeCatalog.from(probes), [
		...rules.rules,
		...extras,
	]);
};

export { loadGovernance };
