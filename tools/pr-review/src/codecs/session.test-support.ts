import type { Session } from "../domain/session.ts";
import { PlaceSessionCodec } from "./session.ts";

const sessionAt = (directory: string): Session =>
	PlaceSessionCodec.decode({
		session: "00000000-0000-4000-8000-000000000000",
		directory,
	});

export { sessionAt };
