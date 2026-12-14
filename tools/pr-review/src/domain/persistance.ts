import type { Definitions } from "../generated/domain/definitions.g.ts";
import type {
	Ledger,
	Principles,
	ProbesFile,
	Rationales,
	ReviewRecord,
	Rules,
} from "../generated/domain/domain.g.ts";

interface Persistence {
	read: (filePath: URL) => Promise<Ledger>;
	write: (filePath: URL, ledger: Ledger) => Promise<Ledger>;
	readReview: (filePath: URL) => Promise<ReviewRecord>;
	writeReview: (filePath: URL, review: ReviewRecord) => Promise<ReviewRecord>;
	readRules: () => Promise<Rules>;
	readPrinciples: () => Promise<Principles>;
	readRationales: () => Promise<Rationales>;
	readDefinitions: () => Promise<Definitions>;
	readProbes: () => Promise<ProbesFile>;
}

export type { Persistence };
