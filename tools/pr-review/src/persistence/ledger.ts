import { existsSync } from "node:fs";
import { access, constants, mkdir, readdir, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { Effect } from "effect";
import type { DirectoryPath } from "../domain/directory-path.ts";
import { NotValid } from "../domain/errors.ts";
import { Ledger } from "../domain/ledger.ts";
import type { LedgerPersistence } from "../domain/persistance.ts";
import { Posting, type PostingValue } from "../domain/posting.ts";
import type { Session } from "../domain/session.ts";
import { WritableDir } from "../domain/writable-dir.ts";
import {
	Ledger as LedgerSchema,
	type Verdict,
} from "../generated/domain/domain.g.ts";
import { readType, writeType } from "./persistance.ts";

const LEDGER_FILE = "ledger.json";
const POSTED_MARKER = "posted";
const FAILED_MARKER = "failed";
const toNotValid = (err: Error): NotValid => NotValid.fromCause(err);

const readPosting = (dir: DirectoryPath): PostingValue => {
	if (dir.child(POSTED_MARKER).format(existsSync)) {
		return "posted";
	}
	if (dir.child(FAILED_MARKER).format(existsSync)) {
		return "failed";
	}
	return "pending";
};

const hasLedger = (dir: DirectoryPath, name: string): boolean =>
	dir.child(name, LEDGER_FILE).format(existsSync);

const readProbeLedger = async (
	dir: DirectoryPath,
	name: string,
): Promise<readonly [string, readonly Verdict[]]> => {
	const file = dir.child(name, LEDGER_FILE);
	const data = await readType(file.format(pathToFileURL), LedgerSchema);
	return [name, data.verdicts];
};

const readSession = async (session: Session): Promise<Ledger> => {
	const dir = session.directory();
	const entries = await dir.format((raw) =>
		readdir(raw, { withFileTypes: true }),
	);
	const probeNames = entries
		.filter((e) => e.isDirectory() && hasLedger(dir, e.name))
		.map((e) => e.name);
	const loaded = await Promise.all(
		probeNames.map((name) => readProbeLedger(dir, name)),
	);
	const byProbe: Record<string, readonly Verdict[]> = {};
	for (const [name, verdicts] of loaded) {
		byProbe[name] = verdicts;
	}
	return Ledger.assemble(
		[session.targetUrl(), Posting.from(readPosting(dir))],
		byProbe,
	);
};

const writeSession = async (
	dir: DirectoryPath,
	ledger: Ledger,
): Promise<Ledger> => {
	await dir.format((raw) => access(raw, constants.W_OK));
	const posting = ledger.posting().value();
	if (posting === "posted") {
		await dir.child(POSTED_MARKER).format((raw) => writeFile(raw, "", "utf8"));
	} else if (posting === "failed") {
		await dir.child(FAILED_MARKER).format((raw) => writeFile(raw, "", "utf8"));
	}
	await Promise.all(
		ledger.probeLedgers().map(async ([probe, data]) => {
			const probeDir = dir.child(probe);
			await probeDir.format((raw) => mkdir(raw, { recursive: true }));
			await writeType(
				[WritableDir.verified(probeDir), LEDGER_FILE],
				LedgerSchema,
				data,
			);
		}),
	);
	return ledger;
};

const ledgerPersistence: LedgerPersistence = {
	read: (session: Session): Effect.Effect<Ledger, NotValid> =>
		Effect.tryPromise(() => readSession(session)).pipe(
			Effect.mapError(toNotValid),
		),
	write: (session: Session, ledger: Ledger): Effect.Effect<Ledger, NotValid> =>
		Effect.tryPromise(() => writeSession(session.directory(), ledger)).pipe(
			Effect.mapError(toNotValid),
		),
};

export { ledgerPersistence };
