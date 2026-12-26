// Writes openapi.json from the contract: `pnpm openapi`.
import { writeFile } from "node:fs/promises";
import { type ConditionalSchemaConverter, type JSONSchema, OpenAPIGenerator } from "@orpc/openapi";
import type { Type } from "arktype";
import { contract } from "../src/index.ts";

const isType = (schema: unknown): schema is Type =>
  typeof schema === "function" && "toJsonSchema" in schema;
const converter: ConditionalSchemaConverter = {
  condition: isType,
  convert(schema) {
    if (!isType(schema)) return [false, {}];
    const { $schema: _, ...json } = schema.exclude("undefined").toJsonSchema({
      fallback: {
        // Text that is trimmed first: the limits are on what is left. An object with a rule of its
        // own shows such text without its limits, because ArkType gives only what it takes in.
        morph: ({ base, out }) => (out && Object.keys(out).length ? out : base),
        // What JSON Schema can't say, such as a rule across two fields, is left out of the document.
        default: ({ base }) => base,
      },
    });
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- both libraries type JSON Schema, each in its own words
    return [!schema.allows(undefined), json as JSONSchema];
  },
};
const spec = await new OpenAPIGenerator({ schemaConverters: [converter] }).generate(contract, {
  info: { title: "school-os API", version: "0.0.0" },
});
const out = new URL("../openapi.json", import.meta.url);
await writeFile(out, `${JSON.stringify(spec, null, 2)}\n`);
console.log(`Wrote ${out.pathname}`);
