import { readFile, rename, writeFile } from "node:fs/promises";
import { parse } from "yaml";
import type { z } from "zod";
import type { DirectoryPath } from "../domain/directory-path.ts";
import type { WritableDir } from "../domain/writable-dir.ts";

const readType = async <T extends z.ZodType>(
	filePath: DirectoryPath,
	schema: T,
): Promise<z.output<T>> =>
	schema.parse(parse(await filePath.format((raw) => readFile(raw, "utf8"))));

const writeType = async <T extends z.ZodType>(
	[dest, fileName]: readonly [WritableDir, string],
	schema: T,
	data: z.input<T>,
): Promise<z.output<T>> => {
	const validated = schema.parse(data);
	const tmpPath = dest.path().child(`${fileName}.in_progress`);
	const filePath = dest.path().child(fileName);
	await tmpPath.format((raw) =>
		writeFile(raw, JSON.stringify(validated, undefined, 2), "utf8"),
	);
	await tmpPath.format((from) =>
		filePath.format((to) => rename(from, to)),
	);
	return validated;
};

export { readType, writeType };
