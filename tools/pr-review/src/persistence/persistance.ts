import { readdir, readFile, rename, writeFile } from "node:fs/promises";
import slugify from "@sindresorhus/slugify";
import { Effect } from "effect";
import { parse, stringify } from "yaml";
import type { z } from "zod";
import { AllRules } from "../domain/all-rules.ts";
import type { DirectoryPath } from "../domain/directory-path.ts";
import { NotValid } from "../domain/errors.ts";
import { type Ledger, LedgerImpl } from "../domain/ledger.ts";
import type { LedgerPersistence } from "../domain/persistance.ts";
import { Review } from "../domain/review.ts";
import { RuleId } from "../domain/rule-id.ts";
import type { Session } from "../domain/session.ts";
import {
	type ValidAnchor,
	ValidFileAnchor,
	ValidLineAnchor,
} from "../domain/surface.ts";
import {
	Clean,
	Description,
	NotApplicable,
	type Verdict,
	type VerdictTarget,
	Violation,
} from "../domain/verdict.ts";
import {
	type Group,
	Ledger as LedgerSchema,
	type Rule,
	type VerdictEnum,
} from "../generated/domain/domain.g.ts";

const toNotValid = (err: Error): NotValid => NotValid.fromCause(err);

const ledgerFileName = (group: Group): string =>
	`ledger-${slugify(group)}.yaml`;

const readType = async <T extends z.ZodType>(
	filePath: DirectoryPath,
	schema: T,
): Promise<z.output<T>> =>
	schema.parse(parse(await filePath.format((raw) => readFile(raw, "utf8"))));

const writeType = async <T extends z.ZodType>(
	[dir, fileName]: readonly [DirectoryPath, string],
	schema: T,
	data: z.input<T>,
): Promise<z.output<T>> => {
	const validated = schema.parse(data);
	const tmpPath = dir.child(`${fileName}.in_progress`);
	const filePath = dir.child(fileName);
	await tmpPath.format((raw: string) =>
		writeFile(raw, stringify(validated), "utf8"),
	);
	await tmpPath.format((from: string) =>
		filePath.format((to: string) => rename(from, to)),
	);
	return validated;
};

type EncodedAnchor = Extract<VerdictEnum, { type: "violation" }>["anchor"];

const encodeAnchor = (anchor: ValidAnchor): EncodedAnchor =>
	anchor.classify<EncodedAnchor>({
		file: (fa: ReturnType<typeof ValidFileAnchor.of>): EncodedAnchor =>
			fa.format((data) => ({ file: data.file })),
		line: (la: ReturnType<typeof ValidLineAnchor.of>): EncodedAnchor =>
			la.format((data) => ({ file: data.file, line: data.line })),
	});

const encodeVerdicts = (verdicts: readonly Verdict[]): VerdictEnum[] => {
	const rows: VerdictEnum[] = [];
	const target: VerdictTarget = {
		clean: (ruleId: RuleId): void => {
			ruleId.format((id: string): void => {
				rows.push({ ruleId: id, type: "clean" });
			});
		},
		notApplicable: (ruleId: RuleId): void => {
			ruleId.format((id: string): void => {
				rows.push({ ruleId: id, type: "notApplicable" });
			});
		},
		violation: (
			ruleId: RuleId,
			anchor: ValidAnchor,
			description: Description,
		): void => {
			ruleId.format((id: string): void => {
				description.format((text: string): void => {
					rows.push({
						ruleId: id,
						type: "violation",
						description: text,
						anchor: encodeAnchor(anchor),
					});
				});
			});
		},
	};
	for (const verdict of verdicts) {
		verdict.deliverTo(target);
	}
	return rows;
};

const decodeVerdict = (row: VerdictEnum): Verdict => {
	const ruleId = RuleId.of(row.ruleId);
	if (row.type === "clean") {
		return Clean.of(ruleId);
	}
	if (row.type === "notApplicable") {
		return NotApplicable.of(ruleId);
	}
	if (row.anchor.line === undefined) {
		return Violation.of(
			ruleId,
			ValidFileAnchor.of({ file: row.anchor.file }),
			Description.of(row.description),
		);
	}
	return Violation.of(
		ruleId,
		ValidLineAnchor.of({ file: row.anchor.file, line: row.anchor.line }),
		Description.of(row.description),
	);
};

const readProbeLedger = async (
	session: Session,
	group: Group,
): Promise<Ledger> => {
	const dir = session.directory();
	const entries = await dir.format((raw: string) => readdir(raw));
	const fileName = ledgerFileName(group);
	if (!entries.includes(fileName)) {
		return LedgerImpl.of(group);
	}
	const data = await readType(dir.child(fileName), LedgerSchema);
	return LedgerImpl.from(group, data.verdicts.map(decodeVerdict));
};

const readAllLedgers = async (session: Session): Promise<readonly Ledger[]> =>
	Promise.all(
		AllRules.groups().map((group: Group) => readProbeLedger(session, group)),
	);

const ledgerPersistence: LedgerPersistence = {
	readProbe: (
		session: Session,
		group: Group,
	): Effect.Effect<Ledger, NotValid> =>
		Effect.tryPromise(() => readProbeLedger(session, group)).pipe(
			Effect.mapError(toNotValid),
		),
	writeProbe: (
		session: Session,
		ledger: Ledger,
	): Effect.Effect<Ledger, NotValid> =>
		Effect.tryPromise(async () => {
			await writeType(
				[session.directory(), ledgerFileName(ledger.probe())],
				LedgerSchema,
				{
					group: ledger.probe(),
					verdicts: encodeVerdicts(ledger.verdicts()),
				},
			);
			return ledger;
		}).pipe(Effect.mapError(toNotValid)),
	readAll: (session: Session): Effect.Effect<readonly Rule[], NotValid> =>
		Effect.tryPromise(async () =>
			(await readAllLedgers(session)).flatMap((l: Ledger) => l.unjudged()),
		).pipe(Effect.mapError(toNotValid)),
	readReview: (session: Session): Effect.Effect<Review, NotValid> =>
		Effect.tryPromise(async () =>
			Review.of(
				(await readAllLedgers(session)).flatMap((l: Ledger) => l.verdicts()),
			),
		).pipe(Effect.mapError(toNotValid)),
};

export { ledgerPersistence, readType };
