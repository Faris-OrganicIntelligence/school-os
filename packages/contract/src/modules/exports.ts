import "../arktype.config.ts";
import { type } from "arktype";
import { postRead } from "../procedure.ts";

export const exportsProcedures = {
  oneRoster: postRead
    .route({
      method: "POST",
      path: "/exports/oneroster",
      summary:
        "A bulk OneRoster 1.2 CSV export (file name to contents). Principal only; it sends data outside the school",
    })
    .errors({ FORBIDDEN: {} })
    .input(type({ email: "boolean", parents: "boolean" }))
    .output(type("Record<string, string>")),
  full: postRead
    .route({
      method: "POST",
      path: "/exports/full",
      summary:
        "Every school record, one JSON file per kind (file name to contents), so the school can leave at any time. Principal only; sign-in secrets and uploaded files are left out. Private messages, and the reasons given for opening them, are left out unless a reason for including them is given, which the audit log records",
    })
    .errors({ FORBIDDEN: {} })
    .input(
      type({
        /** Include private message threads; the reason goes in the audit log (docs/privacy.md, Messages). */
        "messagesReason?": type("string.trim").to("3 <= string <= 500").or("undefined"),
      }).or("undefined"),
    )
    .output(type("Record<string, string>")),
};
