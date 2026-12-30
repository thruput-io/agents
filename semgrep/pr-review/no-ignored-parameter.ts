// ruleid: no-ignored-parameter
const ignoring = (_given: string, used: string): string => used;

// ruleid: no-ignored-parameter
const ignoringTupleHole = ([, used]: readonly [string, string]): string => used;

const ignoringWithVoid = (given: string, used: string): string => {
	// ruleid: no-ignored-parameter
	void given;
	return used;
};

// ok: no-ignored-parameter
const using = (given: string, used: string): string => given + used;

export { ignoring, ignoringTupleHole, ignoringWithVoid, using };
