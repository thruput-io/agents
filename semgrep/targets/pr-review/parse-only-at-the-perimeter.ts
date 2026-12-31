import { decode } from "../../tools/pr-review/src/codecs/adapters/git-address.ts";
import {
	decode as decodePull,
	encode as encodeAddress,
} from "../../tools/pr-review/src/codecs/adapters/github-address.ts";
import { encode as encodePrepare } from "../../tools/pr-review/src/codecs/main/prepare-response.ts";

interface Codec {
	readonly decode: (text: string) => string;
	readonly encode: (value: string) => string;
}

interface Value {
	readonly codec: Codec;
}

// ok: parse-only-at-the-perimeter
// ruleid: adapter-codecs-only-in-adapters
const adapterEncoded = (url: never): unknown => encodeAddress(url);

const adapterDecoded = (url: never, pull: never, zips: never): unknown =>
	// ok: parse-only-at-the-perimeter
	// ruleid: adapter-codecs-only-in-adapters
	decodePull(url, pull, zips);

// ok: parse-only-at-the-perimeter
// ruleid: adapter-codecs-only-in-adapters
const adapterUnaliased = (fx: never): unknown => decode(fx);

const created = (value: Value, text: string): string =>
	// ok: adapter-codecs-only-in-adapters
	// ruleid: parse-only-at-the-perimeter
	value.codec.decode(text);

// ok: adapter-codecs-only-in-adapters
// ruleid: parse-only-at-the-perimeter
const decoded = (codec: Codec, text: string): string => codec.decode(text);

// ok: adapter-codecs-only-in-adapters
// ruleid: parse-only-at-the-perimeter
const encoded = (codec: Codec, value: string): string => codec.encode(value);

const textDecoded = (decoder: TextDecoder, bytes: Uint8Array): string =>
	// ok: adapter-codecs-only-in-adapters
	// ruleid: parse-only-at-the-perimeter
	decoder.decode(bytes);

const inlineDecoded = (bytes: Uint8Array): string =>
	// ok: adapter-codecs-only-in-adapters
	// ruleid: parse-only-at-the-perimeter
	new TextDecoder().decode(bytes);

const inlineEncoded = (text: string): Uint8Array =>
	// ok: adapter-codecs-only-in-adapters
	// ruleid: parse-only-at-the-perimeter
	new TextEncoder().encode(text);

// ok: adapter-codecs-only-in-adapters
// ruleid: parse-only-at-the-perimeter
const mainCodecEncoded = (outcome: never): unknown => encodePrepare(outcome);

const matched = (pattern: RegExp, text: string): RegExpExecArray | null =>
	// ruleid: parse-only-at-the-perimeter
	pattern.exec(text);

// ruleid: parse-only-at-the-perimeter
const tested = (pattern: RegExp, text: string): boolean => pattern.test(text);

const searched = (text: string, pattern: RegExp): number =>
	// ruleid: parse-only-at-the-perimeter
	text.search(pattern);

// ruleid: parse-only-at-the-perimeter
const replaced = (text: string): string => text.replace("a", "b");

// ruleid: parse-only-at-the-perimeter
const pieces = (text: string): readonly string[] => text.split("\n");

// ruleid: parse-only-at-the-perimeter
const trimmed = (text: string): string => text.trim();

// ok: parse-only-at-the-perimeter
// ok: adapter-codecs-only-in-adapters
const passed = (already: string): string => already;

export {
	adapterDecoded,
	adapterEncoded,
	adapterUnaliased,
	created,
	decoded,
	encoded,
	inlineDecoded,
	inlineEncoded,
	mainCodecEncoded,
	matched,
	passed,
	pieces,
	replaced,
	searched,
	tested,
	textDecoded,
	trimmed,
};
