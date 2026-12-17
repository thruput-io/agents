import { existsSync } from "node:fs";
import {
	access,
	constants,
	mkdir,
	readdir,
	stat,
	writeFile,
} from "node:fs/promises";
import { basename } from "node:path";
import { pathToFileURL } from "node:url";
import { Effect } from "effect";
import type { DirectoryPath } from "../domain/directory-path.ts";
import { NotValid } from "../domain/errors.ts";
import { Ledger } from "../domain/ledger.ts";
import type { LedgerPersistence } from "../domain/persistance.ts";
import { Posting, type PostingValue } from "../domain/posting.ts";
import type { Session } from "../domain/session.ts";
import { TargetUrl } from "../domain/target-url.ts";
import { WritableDir } from "../domain/writable-dir.ts";
import {
	Ledger as LedgerSchema,
	type Verdict,
} from "../generated/domain/domain.g.ts";
import { readType, writeType } from "./persistance.ts";

const LEDGER_FILE = "ledger.json";
const POSTED_MARKER = "posted";
const FAILED_MARKER = "failed";
const SESSION_SEP = "__";
const toNotValid = (err: Error): NotValid => NotValid.fromCause(err);

const decodeTarget = (dir: DirectoryPath): string => {
	const name = dir.format((raw) => basename(raw));
	const idx = name.indexOf(SESSION_SEP);
	if (idx < 0) {
		throw new Error("session directory missing encoded target");
	}
	return decodeURIComponent(name.slice(idx + SESSION_SEP.length));
};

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
): Promise<readonly [string, number, readonly Verdict[]]> => {
	const file = dir.child(name, LEDGER_FILE);
	const [info, data] = await Promise.all([
		file.format((raw) => stat(raw)),
		readType(file.format(pathToFileURL), LedgerSchema),
	]);
	return [name, Math.floor(info.birthtimeMs), data.verdicts];
};

const readSession = async (dir: DirectoryPath): Promise<Ledger> => {
	const target = decodeTarget(dir);
	const entries = await dir.format((raw) =>
		readdir(raw, { withFileTypes: true }),
	);
	const probeNames = entries
		.filter((e) => e.isDirectory() && hasLedger(dir, e.name))
		.map((e) => e.name);
	const loaded = await Promise.all(
		probeNames.map((name) => readProbeLedger(dir, name)),
	);
	const acks: Record<string, number> = {};
	const byProbe: Record<string, readonly Verdict[]> = {};
	for (const [name, ackedAt, verdicts] of loaded) {
		acks[name] = ackedAt;
		byProbe[name] = verdicts;
	}
	return Ledger.assemble(
		[TargetUrl.of(target), Posting.from(readPosting(dir))],
		acks,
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
		Effect.tryPromise(() => readSession(session.directory())).pipe(
			Effect.mapError(toNotValid),
		),
	write: (session: Session, ledger: Ledger): Effect.Effect<Ledger, NotValid> =>
		Effect.tryPromise(() => writeSession(session.directory(), ledger)).pipe(
			Effect.mapError(toNotValid),
		),
};

export { ledgerPersistence };
