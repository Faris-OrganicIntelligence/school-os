import "./arktype.config.ts";
import { type } from "arktype";

// The target domain model (the WIP port). Every record carries a school ID (docs/features.md, "Many schools on one install").
export const Id = type("string");
/** PostgreSQL text holds no NUL byte; one in an ID would fail every read batched with it. */
export const NoNul = type(/^[^\0]*$/);
export const SchoolScoped = type({
  id: Id.describe("Record identifier.", "self"),
  schoolId: Id.describe("School this record belongs to.", "self"),
});
export const IsoDate = type("string").describe("YYYY-MM-DD");
/** The server compares these as text (issue 523), so they must start with the ISO date and time. */
export const IsoDateTime = type("string <= 25")
  .matching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/)
  .describe("ISO 8601 date and time", "self");
