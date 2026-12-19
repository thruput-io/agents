import type { Rule as RuleShape } from "../tools/pr-review/src/generated/domain/rule.g.ts";

// ruleid: no-string-literals-in-domain
type UpperId = Uppercase<RuleShape>;

// ruleid: no-string-literals-in-domain
type KeySmuggle = keyof { readonly hiddenLiteral: never };

// ruleid: no-string-literals-in-domain
type InferItem<T> = T extends readonly (infer Item)[] ? Item : never;

// ruleid: no-string-literals-in-domain
type ChainedParam = Parameters<typeof Sample.of>[0];

// ruleid: no-string-literals-in-domain
type ByteAlias = Uint8Array;

const genericParam = (upper: Uppercase<RuleShape>, key: keyof RuleShape): void => {
	// ruleid: no-string-literals-in-domain
	void upper;
	// ruleid: no-string-literals-in-domain
	void key;
};

class Sample {
	// ok: no-string-literals-in-domain
	private readonly shape: RuleShape;

	private constructor(shape: RuleShape) {
		this.shape = shape;
	}

	static of(shape: RuleShape): Sample {
		return new Sample(shape);
	}

	// ok: no-string-literals-in-domain
	fold<Result>(cases: { readonly rule: (shape: RuleShape) => Result }): Result {
		return cases.rule(this.shape);
	}

	checks(pattern: RegExp): void {
		// ruleid: no-string-literals-in-domain
		void "literal";
		// ruleid: no-string-literals-in-domain
		void `value:${this.shape.id}`;
		// ruleid: no-string-literals-in-domain
		void String();
		// ruleid: no-string-literals-in-domain
		void String.fromCharCode(58);
		// ruleid: no-string-literals-in-domain
		void pattern.source;
		// ruleid: no-string-literals-in-domain
		void Object.keys({ smuggled: 1 });
	}

	fromBytes(bytes: Uint8Array): void {
		// ruleid: no-string-literals-in-domain
		void new TextDecoder().decode(bytes);
	}
}

export type { ByteAlias, ChainedParam, InferItem, KeySmuggle, UpperId };
export { genericParam, Sample };
