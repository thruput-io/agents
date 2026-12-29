import { createReadStream } from "node:fs";
import {
	createServer,
	type IncomingMessage,
	type ServerResponse,
} from "node:http";
import { join } from "node:path";
import process from "node:process";
import { z } from "zod";
import { createAzureHandler } from "./azure.ts";
import { createGitHubHandler } from "./github.ts";

const HTTP_OK = 200;
const NOT_FOUND = 404;

interface Invocation {
	readonly method: string;
	readonly path: string;
	readonly body: string | object;
}

const [root, port] = z
	.tuple([z.string().min(1), z.coerce.number().int().positive()])
	.parse(process.argv.slice(2));

const handleGitHub = createGitHubHandler(root, port);
const handleAzure = createAzureHandler(root);
const invocations: Invocation[] = [];

const readBody = (request: IncomingMessage): Promise<string> =>
	new Promise((resolve, reject) => {
		const chunks: Buffer[] = [];
		request.on("data", (chunk: Buffer) => {
			chunks.push(chunk);
		});
		request.on("end", () => {
			resolve(Buffer.concat(chunks).toString("utf8"));
		});
		request.on("error", reject);
	});

const parseBody = (
	contentType: string | undefined,
	raw: string,
): string | object => {
	if (raw.length === 0) {
		return "";
	}
	if (contentType?.includes("application/json")) {
		return z.object({}).loose().parse(JSON.parse(raw));
	}
	return raw;
};

const handleInvocations = (
	pathname: string,
	response: ServerResponse,
): boolean => {
	if (pathname !== "/_invocations") {
		return false;
	}
	response
		.writeHead(HTTP_OK, { "content-type": "application/json" })
		.end(JSON.stringify(invocations));
	return true;
};

const dispatch = (
	request: IncomingMessage,
	parsed: URL,
	response: ServerResponse,
): void => {
	if (
		handleGitHub(request.method, parsed.pathname, response) ||
		handleAzure(request.method, parsed, response)
	) {
		return;
	}
	createReadStream(join(root, parsed.pathname))
		.on("error", () => {
			response.writeHead(NOT_FOUND).end();
		})
		.pipe(response);
};

const handleRequest = async (
	request: IncomingMessage,
	parsed: URL,
	response: ServerResponse,
): Promise<void> => {
	const raw = await readBody(request);
	invocations.push({
		method: z.string().parse(request.method),
		path: parsed.pathname,
		body: parseBody(request.headers["content-type"], raw),
	});
	dispatch(request, parsed, response);
};

const server = createServer((request, response) => {
	const parsed = new URL(z.string().parse(request.url), "http://mock");

	if (handleInvocations(parsed.pathname, response)) {
		return;
	}

	handleRequest(request, parsed, response).catch(() => {
		response.writeHead(NOT_FOUND).end();
	});
});

server.listen(port, () => {
	process.stdout.write("listening\n");
});
