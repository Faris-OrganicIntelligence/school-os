import "../arktype.config.ts";
import { type } from "arktype";
import { api } from "../procedure.ts";
import { valid } from "../valid.ts";

/** The short code for one unexpected error, in the log, the `incident` table and what the person sees. */
export const ErrorRef = type(/^ERR-[0-9A-HJKMNP-TV-Z]{6}$/);

// Crockford's base 32: no I, L, O or U, so a code read out on the phone isn't misheard.
const LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const newErrorRef = () =>
  `ERR-${Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) => LETTERS[byte % 32]).join("")}`;

// Keeps what it doesn't know: ArkType can't copy an Error, so it would delete the rest from the original.
const WithErrorRef = type({ "+": "ignore", data: { "+": "ignore", errorRef: ErrorRef } });
/** The code a 5xx reply carries in its data (server-errors.ts), or undefined. */
export function errorRefOf(error: unknown): string | undefined {
  return valid(WithErrorRef, error)?.data.errorRef;
}

export const incidentsProcedures = {
  reportClient: api
    .route({
      method: "POST",
      path: "/incidents/client",
      summary:
        "Record that a screen crashed: its code, route and error name, never the message. Anyone signed in",
    })
    .input(
      type({
        ref: ErrorRef,
        route: "string <= 500",
        errorName: "string <= 200",
        appVersion: "string <= 100",
      }),
    )
    .output(type({ ref: ErrorRef })),
};
