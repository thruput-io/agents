import { readFile, rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { DirectoryPath } from "../domain/directory-path.ts";

const writeAtomicPayload = async (
	destFile: DirectoryPath,
	tmpFile: DirectoryPath,
	payload: Response,
): Promise<void> => {
	const destPath = destFile.format((rawPath) => resolve(rawPath));
	const tmpPath = tmpFile.format((rawPath) => resolve(rawPath));
	await writeFile(tmpPath, await payload.bytes());
	await rename(tmpPath, destPath);
};

const readSessionPayload = async (
	sourceFile: DirectoryPath,
): Promise<Response> => {
	const sourcePath = sourceFile.format((rawPath) => resolve(rawPath));
	return new Response(await readFile(sourcePath));
};

export { readSessionPayload, writeAtomicPayload };
