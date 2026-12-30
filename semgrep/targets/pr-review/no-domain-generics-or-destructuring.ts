import type { Effect } from "effect";

class ConcreteItem {
	private readonly label: string;

	private constructor(label: string) {
		this.label = label;
		Object.freeze(this);
	}

	static of(label: string): ConcreteItem {
		return new ConcreteItem(label);
	}

	// ok: no-declared-generics-in-domain
	// ok: no-parameter-destructuring
	sameAs(other: ConcreteItem): boolean {
		return this.label === other.label;
	}

	// ok: no-declared-generics-in-domain
	listAll(): readonly ConcreteItem[] {
		return [this];
	}

	// ok: no-declared-generics-in-domain
	either(): ConcreteItem | Error {
		return this;
	}

	// ok: no-declared-generics-in-domain
	load(): Effect.Effect<ConcreteItem, Error> {
		throw new Error("stub");
	}
}

class GenericBox<Payload> {
	// ruleid: no-declared-generics-in-domain
	private readonly item: Payload;

	// ruleid: no-declared-generics-in-domain
	constructor(item: Payload) {
		this.item = item;
	}

	// ruleid: no-declared-generics-in-domain
	unwrap(): Payload {
		return this.item;
	}
}

interface GenericVisitor<Answer> {
	// ruleid: no-declared-generics-in-domain
	readonly onItem: (item: ConcreteItem) => Answer;
}

// ruleid: no-declared-generics-in-domain
const genericIdentity = <Value>(input: Value): Value => input;

// ruleid: no-parameter-destructuring
const packedTupleArrow = ([first, second]: readonly [
	ConcreteItem,
	ConcreteItem,
]): ConcreteItem => (first.sameAs(second) ? first : second);

// ruleid: no-parameter-destructuring
const packedObjectArrow = ({
	first,
}: {
	readonly first: ConcreteItem;
}): ConcreteItem => first;

class TupleDestructuringService {
	// ruleid: no-parameter-destructuring
	takeTuple([first]: readonly [ConcreteItem]): ConcreteItem {
		return first;
	}
}

class ObjectDestructuringService {
	// ruleid: no-parameter-destructuring
	takeObject({ first }: { readonly first: ConcreteItem }): ConcreteItem {
		return first;
	}
}

export type { GenericVisitor };
export {
	ConcreteItem,
	GenericBox,
	genericIdentity,
	ObjectDestructuringService,
	packedObjectArrow,
	packedTupleArrow,
	TupleDestructuringService,
};
