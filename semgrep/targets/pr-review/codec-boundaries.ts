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

interface WireCodec {
	readonly encode: (input: string) => string;
	readonly decode: (input: string) => string;
}

declare const encodeAddress: (url: string) => Effect.Effect<string>;
declare const decodePull: (raw: string) => Effect.Effect<string>;
declare const decodeReviewResult: (
	fx: Effect.Effect<string>,
) => Effect.Effect<string>;
declare const wireCodec: WireCodec;

// ok: no-adapter-codec-abuse
const legitAdapterFlow = (url: string): Effect.Effect<string> =>
	encodeAddress(url).pipe(Effect.flatMap((coords) => decodePull(coords)));

class LegitAdapterHost {
	// ok: no-adapter-codec-abuse
	getChange(url: string): Effect.Effect<string> {
		return encodeAddress(url).pipe(Effect.flatMap((c) => decodePull(c)));
	}

	// ok: no-adapter-codec-abuse
	postReport(url: string): Effect.Effect<string> {
		return decodeReviewResult(encodeAddress(url));
	}
}

const abuseInLoops = (items: readonly string[]): void => {
	for (const item of items) {
		// ruleid: no-adapter-codec-abuse
		encodeAddress(item);
	}
	while (items.length > 0) {
		// ruleid: no-adapter-codec-abuse
		wireCodec.decode("x");
	}
};

const abuseInIterations = (items: readonly string[]): void => {
	items.map((item) =>
		// ruleid: no-adapter-codec-abuse
		decodePull(item),
	);
	items.flatMap((item) => [
		// ruleid: no-adapter-codec-abuse
		wireCodec.encode(item),
	]);
	items.forEach((item) => {
		// ruleid: no-adapter-codec-abuse
		encodeAddress(item);
	});
};

const abuseInEffectForEach = (
	items: readonly string[],
): Effect.Effect<readonly string[]> =>
	Effect.forEach(items, (item) =>
		// ruleid: no-adapter-codec-abuse
		decodePull(item),
	);

const abuseTwoDecodesInBody = (url: string): Effect.Effect<string> => {
	const first = decodePull(url);
	// ruleid: no-adapter-codec-abuse
	return decodeReviewResult(first);
};

const abuseNestedDecode = (url: string): Effect.Effect<string> =>
	decodeReviewResult(
		// ruleid: no-adapter-codec-abuse
		decodePull(url),
	);

const abuseChainedDecode = (url: string): Effect.Effect<string> =>
	decodePull(url).pipe(
		Effect.flatMap((x) =>
			// ruleid: no-adapter-codec-abuse
			decodeReviewResult(Effect.succeed(x)),
		),
	);

// ruleid: single-export-per-client-codec
export {
	abuseChainedDecode,
	abuseInEffectForEach,
	abuseInIterations,
	abuseInLoops,
	abuseNestedDecode,
	abuseTwoDecodesInBody,
	BadHost,
	badParam,
	badReturn,
	GoodHost,
	goodCodec,
	LegitAdapterHost,
	legitAdapterFlow,
	one,
	runBad,
};
