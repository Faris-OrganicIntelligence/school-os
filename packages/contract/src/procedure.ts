import "./arktype.config.ts";
import { oc } from "@orpc/contract";
import { type } from "arktype";
import { apiErrors } from "./errors.ts";
import { PersonId, SectionId } from "./schemas.ts";

// Every procedure can be refused for no session or too many requests (errors.ts).
export const api = oc.$meta<{ reads?: boolean }>({}).errors({
  UNAUTHORIZED: apiErrors.UNAUTHORIZED,
  TOO_MANY_REQUESTS: apiErrors.TOO_MANY_REQUESTS,
});

/**
 * A POST that only reads, such as a search whose text must stay out of URLs, or an export. The server
 * never saves its reply for a resend: it runs again, access check and audit entry included.
 */
export const postRead = api.meta({ reads: true });

// Every record carries schoolId, so exports, audits and multi-school accounts never lose track of the school.
export const id = type("string >= 1");

export const ByStudent = type({ studentId: PersonId });
export const BySection = type({ sectionId: SectionId });
