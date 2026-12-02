import { parse, stringify } from "yaml";
import { z } from "zod";
import { YamlText } from "../../generated/client/yaml-text.g.ts";

const yamlOf = <Shape extends z.ZodType>(
	shape: Shape,
): z.ZodCodec<typeof YamlText, Shape> =>
	z.codec(YamlText, shape, {
		decode: (text: YamlText): z.input<Shape> => parse(text),
		encode: (value: z.input<Shape>): YamlText => stringify(value),
	});

export type { YamlText } from "../../generated/client/yaml-text.g.ts";
export { yamlOf };
