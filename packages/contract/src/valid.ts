import { ArkErrors } from "arktype";

/** The data as the schema gives it, or undefined when it doesn't fit: `valid(Language, text)`. */
export function valid<T>(schema: (data: unknown) => T | ArkErrors, data: unknown): T | undefined {
  const checked = schema(data);
  return checked instanceof ArkErrors ? undefined : checked;
}
