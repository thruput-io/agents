import type { Definitions } from "../generated/domain/definitions.g.ts";
import type {
	Ledger,
	Principles,
	ProbesFile,
	Rationales,
	Rules,
} from "../generated/domain/domain.g.ts";

interface Persistence {
	read: (filePath: URL) => Promise<Ledger>;
	write: (filePath: URL, ledger: Ledger) => Promise<Ledger>;
	readRules: () => Promise<Rules>;
	readPrinciples: () => Promise<Principles>;
	readRationales: () => Promise<Rationales>;
	readDefinitions: () => Promise<Definitions>;
	readProbes: () => Promise<ProbesFile>;
}

export type { Persistence };
