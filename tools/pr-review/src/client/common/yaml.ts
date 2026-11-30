import { parse, stringify } from "yaml";
import { z } from "zod";

const yamlOf = <Shape extends z.ZodType>(
	shape: Shape,
): z.ZodCodec<z.ZodString, Shape> =>
	z.codec(z.string(), shape, {
		decode: (text: string): z.input<Shape> => parse(text),
		encode: (value: z.input<Shape>): string => stringify(value),
	});

export { yamlOf };
