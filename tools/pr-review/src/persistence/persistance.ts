import { readFile, rename, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { parse } from "yaml";
import type { z } from "zod";
import type { WritableDir } from "../domain/writable-dir.ts";

const readType = async <T extends z.ZodType>(
	filePath: URL,
	schema: T,
): Promise<z.output<T>> =>
	schema.parse(parse(await readFile(filePath, "utf8")));

const writeType = async <T extends z.ZodType>(
	[dest, fileName]: readonly [WritableDir, string],
	schema: T,
	data: z.input<T>,
): Promise<z.output<T>> => {
	const validated = schema.parse(data);
	const tmpPath = dest
		.path()
		.child(`${fileName}.in_progress`)
		.format(pathToFileURL);
	const filePath = dest.path().child(fileName).format(pathToFileURL);
	await writeFile(tmpPath, JSON.stringify(validated, undefined, 2), "utf8");
	await rename(tmpPath, filePath);
	return validated;
};

export { readType, writeType };
