import { unzipSync, zipSync } from "fflate";

const relativeName = (name: string): string => {
	const slash = name.indexOf("/");

	if (slash >= 0) {
		return name.slice(slash + 1);
	}

	return name;
};

const stripTopDirectory = (zipBytes: Uint8Array): Uint8Array => {
	const entries = Object.entries(unzipSync(zipBytes)).flatMap(
		([name, content]): (readonly [string, Uint8Array])[] => {
			const relative = relativeName(name);

			if (relative.length > 0 && !relative.endsWith("/")) {
				return [[relative, content] as const];
			}

			return [];
		},
	);

	return zipSync(Object.fromEntries(entries));
};

export { stripTopDirectory };
