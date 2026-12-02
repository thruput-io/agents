import type { Session } from "../domain/session.ts";
import { decodePlaceSession } from "./session.ts";

const sessionAt = (directory: string): Session =>
	decodePlaceSession({
		session: "00000000-0000-4000-8000-000000000000",
		directory,
	});

export { sessionAt };
