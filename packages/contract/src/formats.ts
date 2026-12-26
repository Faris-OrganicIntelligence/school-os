import "./arktype.config.ts";
import { type } from "arktype";

/** The text formats more than one record uses, on top of ArkType's own keywords. */

/** A time of day, "HH:MM". */
export const ClockTime = type(/^([01]\d|2[0-3]):[0-5]\d$/);
/** A moment in UTC, with seconds or finer: "2026-09-01T12:00:00Z". */
export const UtcDateTime = type("string.date.iso").matching(
  /^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d+)?Z$/,
);
/** A moment as `toISOString()` writes it, so text order is time order. */
export const UtcMillis = type("string.date.iso").matching(
  /^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d:[0-5]\d\.\d{3}Z$/,
);
/** A moment with its offset from UTC, or Z. */
export const OffsetDateTime = type("string.date.iso").matching(
  /^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/,
);
const webAddress = type("string.url").matching(/^https?:\/\//i);
/** A web address people may open: never `javascript:` or `mailto:`. */
export const HttpUrl = type("string.trim").to(webAddress);
/** One a person types in. */
export const HttpUrlInput = type("string.trim").to(webAddress.atMostLength(2000));
export const HttpsUrl = type("string.trim").to(type("string.url").matching(/^https:\/\//i));
/**
 * A whole number in a query string, where every value is text. Not a number, or a fraction: refused.
 */
export const QueryInteger = type("string | number").pipe(Number).to("number.integer");
