import { Effect } from "effect";
import { DirectoryPath } from "../domain/directory-path.ts";
import { NotValid } from "../domain/errors.ts";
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

const readExtras = async (
	root: DirectoryPath,
): Promise<readonly GovernanceEntry[]> => {
	const [
		principles,
		rationales,
		axioms,
		values,
		standards,
		definitions,
		taxonomy,
	] = await Promise.all([
		readType(root.child("rules", "Principles.yaml"), Principles),
		readType(root.child("rules", "Rationales.yaml"), Rationales),
		readType(root.child("rules", "Axioms.yaml"), Axioms),
		readType(root.child("rules", "Values.yaml"), Values),
		readType(root.child("rules", "Standards.yaml"), Standards),
		readType(root.child("rules", "Definitions.yaml"), Definitions),
		readType(root.child("rules", "CodingPyramid.yaml"), Taxonomy),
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

const loadGovernance = (rawRoot: string): Effect.Effect<Governance, NotValid> =>
	DirectoryPath.from(rawRoot).pipe(
		Effect.flatMap((root) =>
			Effect.tryPromise(async () => {
				const [rules, probes, extras] = await Promise.all([
					readType(root.child("rules", "Rules.yaml"), Rules),
					readType(root.child("probes", "probes.yaml"), ProbesFile),
					readExtras(root),
				]);
				return Governance.of(rules, ProbeCatalog.from(probes), [
					...rules.rules,
					...extras,
				]);
			}).pipe(
				Effect.mapError((err: Error): NotValid => NotValid.fromCause(err)),
			),
		),
	);

export { loadGovernance };
