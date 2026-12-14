import { unzipSync, zipSync } from "fflate";

const relativeName = (name: string): string => {
	const slash = name.indexOf("/");

	if (slash >= 0) {
		return name.slice(slash + 1);
	}

	return name;
};

const stripTopDirectory = (zipBytes: Uint8Array): Uint8Array => {
	const entries = Object.entries(unzipSync(zipBytes));
	const stripped: Record<string, Uint8Array> = {};

	for (const [name, content] of entries) {
		const relative = relativeName(name);

		if (relative.length > 0 && !relative.endsWith("/")) {
			stripped[relative] = content;
		}
	}

	return zipSync(stripped);
};

export { stripTopDirectory };
