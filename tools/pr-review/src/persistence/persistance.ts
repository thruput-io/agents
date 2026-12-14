import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import type { z } from "zod";
import type { Persistence } from "../domain/persistance.ts";
import { Definitions } from "../generated/domain/definitions.g.ts";
import {
	Ledger,
	Principles,
	ProbesFile,
	Rationales,
	ReviewRecord,
	Rules,
} from "../generated/domain/domain.g.ts";

const readTyped = async <T extends z.ZodType>(
	filePath: URL,
	schema: T,
): Promise<z.output<T>> =>
	schema.parse(parse(await readFile(filePath, "utf8")));

const writeTypedJson = async <T extends z.ZodType>(
	filePath: URL,
	schema: T,
	data: z.input<T>,
): Promise<z.output<T>> => {
	const validated = schema.parse(data);
	await mkdir(dirname(fileURLToPath(filePath)), { recursive: true });
	await writeFile(filePath, JSON.stringify(validated, undefined, 2));
	return validated;
};

const bundled = (relativePath: string): URL =>
	new URL(relativePath, import.meta.url);

const diskPersistence: Persistence = {
	read: (filePath: URL): Promise<Ledger> => readTyped(filePath, Ledger),
	write: (filePath: URL, ledger: Ledger): Promise<Ledger> =>
		writeTypedJson(filePath, Ledger, ledger),
	readReview: (filePath: URL): Promise<ReviewRecord> =>
		readTyped(filePath, ReviewRecord),
	writeReview: (filePath: URL, review: ReviewRecord): Promise<ReviewRecord> =>
		writeTypedJson(filePath, ReviewRecord, review),
	readRules: (): Promise<Rules> =>
		readTyped(bundled("../../rules/Rules.yaml"), Rules),
	readPrinciples: (): Promise<Principles> =>
		readTyped(bundled("../../rules/Principles.yaml"), Principles),
	readRationales: (): Promise<Rationales> =>
		readTyped(bundled("../../rules/Rationales.yaml"), Rationales),
	readDefinitions: (): Promise<Definitions> =>
		readTyped(bundled("../../rules/Definitions.yaml"), Definitions),
	readProbes: (): Promise<ProbesFile> =>
		readTyped(bundled("../../probes/probes.yaml"), ProbesFile),
};

export { diskPersistence };
