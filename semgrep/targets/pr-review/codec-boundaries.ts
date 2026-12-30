import { Effect } from "effect";
import type { Host } from "../../tools/pr-review/src/domain/host.ts";
import type { Probe } from "../../tools/pr-review/src/domain/probe.ts";
import type { Rule } from "../../tools/pr-review/src/domain/rule.ts";

// ruleid: no-inline-object-type-in-codecs
const badParam = ({ probe }: { readonly probe: Probe }): Probe => probe;

// ruleid: no-inline-object-type-in-codecs
const badReturn = (probe: Probe): Effect.Effect<{ readonly probe: Probe }, never> =>
	Effect.succeed({ probe });

// ok: no-inline-object-type-in-codecs
const goodCodec = (probe: Probe): Effect.Effect<Probe, never> =>
	Effect.succeed(probe);

const runBad = (probe: Probe): Probe =>
	// ruleid: no-effect-runner-outside-entrypoints
	Effect.runSync(Effect.succeed(probe));

// ruleid: no-partial-host-adapter
class BadHost implements Pick<Host, "canHandle"> {
	canHandle(): never {
		return undefined as never;
	}
}

// ok: no-partial-host-adapter
class GoodHost implements Host {
	canHandle(): never {
		return undefined as never;
	}
	postReport(): never {
		return undefined as never;
	}
}

const one = (rule: Rule): Rule => rule;

// ruleid: single-export-per-client-codec
export { badParam, badReturn, BadHost, goodCodec, GoodHost, one, runBad };
