import type { ServerResponse } from "node:http";

const HTTP_OK = 200;
const NOT_FOUND = 404;

const sendJson = (
	response: ServerResponse,
	status: number,
	body: object,
): void => {
	response
		.writeHead(status, { "content-type": "application/json" })
		.end(JSON.stringify(body));
};

const sendFromMap = <T extends object>(
	items: ReadonlyMap<string, T>,
	key: string,
	response: ServerResponse,
): boolean => {
	const found = items.get(key);
	if (found === undefined) {
		sendJson(response, NOT_FOUND, { message: "Not Found" });
		return true;
	}
	sendJson(response, HTTP_OK, found);
	return true;
};

export { HTTP_OK, NOT_FOUND, sendFromMap, sendJson };
