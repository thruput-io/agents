import { Effect } from "effect";
import type { z } from "zod";
import { NotValid } from "../../domain/errors.ts";
import { ModelMapping } from "../../domain/model-mapping.ts";
import { PermissionMapping } from "../../domain/permission-mapping.ts";
import { SpawnTemplate } from "../../domain/spawn-template.ts";
import { TargetUrl } from "../../domain/target-url.ts";
import { PrepareBody } from "../../generated/client/review-tool.g.ts";

const envOf = (
	env: Readonly<Record<string, string>> | undefined,
): Readonly<Record<string, string>> => {
	if (env === undefined) {
		return {};
	}
	return env;
};

const toSpawn = (
	spec: z.output<typeof PrepareBody.shape.spawn>,
): Effect.Effect<SpawnTemplate, NotValid> => {
	const [bin, ...args] = spec.template;
	if (bin === undefined || bin.length === 0) {
		return Effect.fail(NotValid);
	}
	const models = ModelMapping.of(spec.models.fast, spec.models.reasoning);
	const permissions = PermissionMapping.of(
		spec.permissions["review-tool"],
		spec.permissions["repo-read"],
		spec.permissions.web,
	);
	return Effect.succeed(
		SpawnTemplate.of([bin, args, envOf(spec.env)], models, permissions),
	);
};

const buildPrepared = (
	parsed: z.output<typeof PrepareBody>,
): Effect.Effect<
	readonly [
		TargetUrl,
		z.output<typeof PrepareBody.shape.workdir>,
		SpawnTemplate,
	],
	NotValid
> => {
	const { url, workdir, spawn } = PrepareBody.decode(parsed);
	const targetUrl = TargetUrl.of(url);
	return toSpawn(spawn).pipe(
		Effect.map(
			(
				template: SpawnTemplate,
			): readonly [
				TargetUrl,
				z.output<typeof PrepareBody.shape.workdir>,
				SpawnTemplate,
			] => [targetUrl, workdir, template],
		),
	);
};

const decode = (
	raw: Effect.Effect<z.output<typeof PrepareBody>, Error>,
): Effect.Effect<
	readonly [
		TargetUrl,
		z.output<typeof PrepareBody.shape.workdir>,
		SpawnTemplate,
	],
	NotValid
> =>
	raw.pipe(
		Effect.mapError((err: Error): NotValid => NotValid.fromCause(err)),
		Effect.flatMap(buildPrepared),
	);

export { decode };
