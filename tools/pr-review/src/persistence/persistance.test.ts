import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as it } from "node:test";
import { Effect } from "effect";
import { AllRules } from "../domain/all-rules.ts";
import { DirectoryPath } from "../domain/directory-path.ts";
import { NotValid } from "../domain/errors.ts";
import { LedgerImpl } from "../domain/ledger.ts";
import { RuleId } from "../domain/rule-id.ts";
import { Session } from "../domain/session.ts";
import { ValidFileAnchor, ValidLineAnchor } from "../domain/surface.ts";
import { TargetUrl } from "../domain/target-url.ts";
import {
	Clean,
	Description,
	NotApplicable,
	Violation,
} from "../domain/verdict.ts";
import type { ProbeId as Probe, Rule } from "../generated/domain/domain.g.ts";
import { ledgerPersistence } from "./persistance.ts";

const makeRule = (id: string, group: Probe): Rule => ({
	id,
	marker: "MUST",
	group,
	parent: "Do One Thing",
	body: "Rule body.",
});

const setupRules = (): void => {
	AllRules.use({
		rules: [
			makeRule("Stated purpose", "Purpose"),
			makeRule("Keep pull requests small", "Purpose"),
			makeRule("No silent catch", "Failure Handling"),
			makeRule("Delete unused", "Reuse"),
		],
	});
};

const makeSession = (): Session => {
	const raw = mkdtempSync(join(tmpdir(), "ledger-persist-"));
	return Session.of(
		Effect.runSync(DirectoryPath.from(raw)),
		TargetUrl.of("https://github.com/org/repo/pull/1"),
	);
};

it("readProbe returns an empty ledger on a fresh session directory", async () => {
	setupRules();
	const session = makeSession();
	const ledger = await Effect.runPromise(
		ledgerPersistence.readProbe(session, "Purpose"),
	);
	assert.deepEqual(
		[ledger.probe(), ledger.verdicts().length, ledger.unjudged().length],
		["Purpose", 0, 2],
	);
});

const TOTAL_VERDICTS = 4;
const VIOLATION_LINE = 12;

const seedLedgers = async (session: Session): Promise<void> => {
	const purpose = LedgerImpl.from("Purpose", [
		Clean.of(RuleId.of("Stated purpose")),
		Violation.of(
			RuleId.of("Keep pull requests small"),
			ValidFileAnchor.of({ file: "src/app.ts" }),
			Description.of("Too large"),
		),
	]);
	const failure = LedgerImpl.from("Failure Handling", [
		Violation.of(
			RuleId.of("No silent catch"),
			ValidLineAnchor.of({ file: "src/app.ts", line: VIOLATION_LINE }),
			Description.of("Swallows error"),
		),
	]);
	const reuse = LedgerImpl.from("Reuse", [
		NotApplicable.of(RuleId.of("Delete unused")),
	]);
	await Effect.runPromise(ledgerPersistence.writeProbe(session, purpose));
	await Effect.runPromise(ledgerPersistence.writeProbe(session, failure));
	await Effect.runPromise(ledgerPersistence.writeProbe(session, reuse));
};

it("writeProbe and readProbe round-trip clean, notApplicable, and violation verdicts", async () => {
	setupRules();
	const session = makeSession();
	await seedLedgers(session);
	const loaded = await Effect.runPromise(
		ledgerPersistence.readProbe(session, "Purpose"),
	);
	const review = await Effect.runPromise(ledgerPersistence.readReview(session));
	const unjudged = await Effect.runPromise(ledgerPersistence.readAll(session));
	assert.deepEqual(
		[
			loaded.verdicts().length,
			loaded.unjudged().length,
			review.verdicts().length,
			unjudged.length,
		],
		[2, 0, TOTAL_VERDICTS, 0],
	);
});

it("readProbe, writeProbe, and readAll fail with NotValid on missing directory", async () => {
	setupRules();
	const missing = makeSession();
	rmSync(
		missing.directory().format((raw: string): string => raw),
		{
			recursive: true,
			force: true,
		},
	);
	const readErr = await Effect.runPromise(
		Effect.flip(ledgerPersistence.readProbe(missing, "Purpose")),
	);
	const writeErr = await Effect.runPromise(
		Effect.flip(
			ledgerPersistence.writeProbe(missing, LedgerImpl.of("Purpose")),
		),
	);
	const allErr = await Effect.runPromise(
		Effect.flip(ledgerPersistence.readAll(missing)),
	);
	assert.deepEqual(
		[readErr, writeErr, allErr].map(
			(e: NotValid): boolean => e.match === NotValid.match,
		),
		[true, true, true],
	);
});

it("readReview fails with NotValid on corrupt ledger YAML", async () => {
	setupRules();
	const corrupt = makeSession();
	writeFileSync(
		corrupt
			.directory()
			.child("ledger-purpose.yaml")
			.format((raw: string): string => raw),
		"not: valid: ledger",
	);
	const corruptErr = await Effect.runPromise(
		Effect.flip(ledgerPersistence.readReview(corrupt)),
	);
	assert.equal(corruptErr.match === NotValid.match, true);
});
