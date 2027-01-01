import assert from "node:assert/strict";
import { test as it } from "node:test";
import { Effect } from "effect";
import { NotValid } from "../../domain/errors.ts";
import type { Probe, Session } from "../../domain/index.ts";
import { Instructions } from "../../domain/instructions.ts";
import { Term } from "../../domain/term.ts";
import type { Answer } from "../common/answer.ts";
import { ProbeHandle } from "../common/probe-handle.ts";
import type { BriefingTarget } from "./probe-session.ts";
import { createSubProbeFixture } from "./sub-command-line.test-support.ts";
import { BriefingProbeReader } from "./sub-command-line.ts";

const fixture = createSubProbeFixture();
const emptyReader = BriefingProbeReader.forHandle(ProbeHandle.from(""));
const sampleInstructions = Instructions.of([
	["Step"],
	"Context",
	["Usage"],
	"Request",
]);

const recordingBriefingTarget = (
	seen: Array<readonly [string, Probe, Session]>,
): BriefingTarget => ({
	instructions: (
		probe: Probe,
		session: Session,
	): Effect.Effect<Instructions> => {
		seen.push(["instructions", probe, session]);
		return Effect.succeed(sampleInstructions);
	},
	rules: (probe: Probe, session: Session): Effect.Effect<Answer> => {
		seen.push(["rules", probe, session]);
		return Effect.succeed({ rules: [] });
	},
});

it("instructions, rules, and context decode and dispatch the client probe handle", () => {
	const seen: Array<readonly [string, Probe, Session]> = [];
	const target = recordingBriefingTarget(seen);
	const instrOut = Effect.runSync(
		Effect.flatMap(fixture.briefing.instructions(), (ps) =>
			ps.instructionsOn(target),
		),
	);
	const rulesOut = Effect.runSync(
		Effect.flatMap(fixture.briefing.rules(), (ps) => ps.rulesOn(target)),
	);
	const context = Effect.runSync(fixture.briefing.context());

	assert.deepEqual(
		[seen, instrOut, rulesOut, context],
		[
			[
				["instructions", "Purpose", fixture.session],
				["rules", "Purpose", fixture.session],
			],
			sampleInstructions,
			{ rules: [] },
			fixture.session,
		],
	);
});

it("an empty probe handle is not valid", () => {
	const refused = Effect.runSync(Effect.flip(emptyReader.rules()));

	assert.equal(refused, NotValid);
});

it("define decodes the probe and dispatches the term", () => {
	const seen: Term[] = [];
	const entry = Effect.runSync(
		Effect.flatMap(fixture.briefing.define(["[[Ledger]]"]), (cmd) =>
			cmd.defineOn({
				define: (term: Term) => {
					seen.push(term);
					return Effect.succeed({ id: "Ledger", specification: "Audit." });
				},
			}),
		),
	);

	assert.deepEqual(
		[seen, entry],
		[
			[Effect.runSync(Term.from("ledger"))],
			{ id: "Ledger", specification: "Audit." },
		],
	);
});
