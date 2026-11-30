interface Codec {
	readonly decode: (text: string) => string;
	readonly encode: (value: string) => string;
}

interface Value {
	readonly codec: Codec;
}

// ruleid: parse-only-at-the-perimeter
const created = (value: Value, text: string): string => value.codec.decode(text);

// ruleid: parse-only-at-the-perimeter
const decoded = (codec: Codec, text: string): string => codec.decode(text);

// ruleid: parse-only-at-the-perimeter
const encoded = (codec: Codec, value: string): string => codec.encode(value);

// ok: parse-only-at-the-perimeter
const passed = (already: string): string => already;

export { created, decoded, encoded, passed };
