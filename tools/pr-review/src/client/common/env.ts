import { Config, Effect, Schema } from "effect";

const readEnv = (key: string): Effect.Effect<string> =>
	Effect.gen(function* loadEnv() {
		return yield* Config.schema(Schema.String, key).pipe(
			Config.withDefault(String()),
		);
	}).pipe(Effect.orElseSucceed(String));

export { readEnv };
