import { accessSync, constants, mkdirSync } from "node:fs";
import { Effect } from "effect";
import type { z } from "zod";
import { NotValid, WorkdirFailed } from "../../domain/errors.ts";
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
	const permissions = PermissionMapping.of({
		reviewTool: spec.permissions["review-tool"],
		repoRead: spec.permissions["repo-read"],
		web: spec.permissions.web,
	});
	return Effect.succeed(
		SpawnTemplate.of([bin, args, envOf(spec.env)], models, permissions),
	);
};

const ensureWorkdir = (
	workdir: z.output<typeof PrepareBody.shape.workdir>,
): Effect.Effect<z.output<typeof PrepareBody.shape.workdir>, WorkdirFailed> =>
	Effect.try((): z.output<typeof PrepareBody.shape.workdir> => {
		mkdirSync(workdir, { recursive: true });
		accessSync(workdir, constants.W_OK);

		return workdir;
	}).pipe(
		Effect.mapError(
			(err: Error): WorkdirFailed => WorkdirFailed.fromCause(err),
		),
	);

const buildPrepared = (
	parsed: z.output<typeof PrepareBody>,
): Effect.Effect<
	readonly [
		TargetUrl,
		z.output<typeof PrepareBody.shape.workdir>,
		SpawnTemplate,
	],
	NotValid | WorkdirFailed
> => {
	const { url, workdir, spawn } = PrepareBody.decode(parsed);
	const targetUrl = TargetUrl.of(url);
	return Effect.all([toSpawn(spawn), ensureWorkdir(workdir)]).pipe(
		Effect.map(
			([template, dir]: readonly [
				SpawnTemplate,
				z.output<typeof PrepareBody.shape.workdir>,
			]): readonly [
				TargetUrl,
				z.output<typeof PrepareBody.shape.workdir>,
				SpawnTemplate,
			] => [targetUrl, dir, template],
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
	NotValid | WorkdirFailed
> =>
	raw.pipe(
		Effect.mapError((err: Error): NotValid => NotValid.fromCause(err)),
		Effect.flatMap(buildPrepared),
	);

export { decode };
