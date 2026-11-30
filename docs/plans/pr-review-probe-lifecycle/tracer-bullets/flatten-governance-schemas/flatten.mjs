import { readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import $RefParser from "@apidevtools/json-schema-ref-parser";

const PUBLISHED = "https://thruput.se/agents/schemas/governance/";
const [directory, name] = process.argv.slice(2);

const local = {
	order: 1,
	canRead: (file) => file.url.startsWith(PUBLISHED),
	read: (file) =>
		readFile(join(directory, file.url.slice(PUBLISHED.length)), "utf8"),
};

const DROPPED = new Set(["$dynamicRef", "$dynamicAnchor", "$id", "$schema"]);

const plain = (node) => {
	if (Array.isArray(node)) return node.map(plain);
	if (node === null || typeof node !== "object") return node;
	return Object.fromEntries(
		Object.entries(node)
			.filter(([key]) => !DROPPED.has(key))
			.map(([key, value]) => [key, plain(value)]),
	);
};

const schema = await $RefParser.dereference(`${PUBLISHED}${name}`, {
	resolve: { local, http: false },
});

process.stdout.write(`${JSON.stringify(plain(schema), null, "\t")}\n`);
