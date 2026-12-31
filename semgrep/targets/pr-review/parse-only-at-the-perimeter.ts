interface Codec {
	readonly decode: (text: string) => string;
	readonly encode: (value: string) => string;
}

interface Value {
	readonly codec: Codec;
}

// ruleid: parse-only-at-the-perimeter
const created = (value: Value, text: string): string => value.codec.decode(text);

// ruleid: encode-decode-only-at-the-perimeter
const decoded = (codec: Codec, text: string): string => codec.decode(text);

// ruleid: encode-decode-only-at-the-perimeter
const encoded = (codec: Codec, value: string): string => codec.encode(value);

// ruleid: parse-only-at-the-perimeter
const matched = (pattern: RegExp, text: string): RegExpExecArray | null => pattern.exec(text);

// ruleid: parse-only-at-the-perimeter
const tested = (pattern: RegExp, text: string): boolean => pattern.test(text);

// ruleid: parse-only-at-the-perimeter
const searched = (text: string, pattern: RegExp): number => text.search(pattern);

// ruleid: parse-only-at-the-perimeter
const replaced = (text: string): string => text.replace("a", "b");

// ruleid: parse-only-at-the-perimeter
const pieces = (text: string): readonly string[] => text.split("\n");

// ruleid: parse-only-at-the-perimeter
const trimmed = (text: string): string => text.trim();

// ok: parse-only-at-the-perimeter
const passed = (already: string): string => already;

export { created, decoded, encoded, matched, passed, pieces, replaced, searched, tested, trimmed };
