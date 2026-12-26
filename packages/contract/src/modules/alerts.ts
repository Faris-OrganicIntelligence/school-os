import "../arktype.config.ts";
import { type } from "arktype";
import { api } from "../procedure.ts";
import { Id, IsoDateTime, SchoolScoped } from "../record.ts";
import { PersonId } from "../schemas.ts";
import { AlertTo } from "./announcements.ts";

export const ALERT_TEMPLATES = [
  "closure",
  "lockdown",
  "weather",
  "earlyDismissal",
  "allClear",
  "custom",
] as const;
export const AlertTemplate = type.enumerated(...ALERT_TEMPLATES);

/** An emergency text to every family, and what happened to it (#23). */
export const Alert = SchoolScoped.merge({
  senderId: PersonId,
  template: AlertTemplate,
  message: "string",
  sentAt: IsoDateTime,
  /** A test goes only to the sender's own phone. */
  test: "boolean",
  segments: "number.integer",
  report: {
    sent: "number.integer",
    delivered: "number.integer",
    failed: "number.integer",
    optedOut: "number.integer",
    noMobile: "number.integer",
    /** Who the notice in the app is for (issue 734). Unset on a test and on older alerts. */
    "inApp?": AlertTo.or("undefined"),
    /** The notice couldn't be posted, so nobody sees the alert in the app. */
    "noticeFailed?": "true | undefined",
    /** Only on the answer to `send`: this record couldn't be saved, so the answer is its only copy. */
    "recordFailed?": "true | undefined",
    /** Families none of whose phones got the text, so the office can call them. */
    notReached: type({
      familyId: Id,
      name: "string",
      reason: "'failed' | 'optedOut' | 'noMobile'",
    }).array(),
  },
});

/** The announcement an alert puts in the app. */
export const alertNoticeId = (alertId: string) => `announcement-${alertId}`;

export type AlertTemplate = typeof AlertTemplate.infer;
export type Alert = typeof Alert.infer;

/** Emergency texts to every family (#23). Principal only. */
export const alertsProcedures = {
  audience: api
    .route({
      method: "GET",
      path: "/alerts/audience",
      summary: "Who an alert would reach right now",
    })
    .errors({ FORBIDDEN: {} })
    .output(
      type({
        families: "number.integer",
        phones: "number.integer",
        noMobile: "number.integer",
        optedOut: "number.integer",
        /** Whether staff would see it in the app: the school's setting (issue 734). */
        staff: "boolean",
      }),
    ),
  send: api
    .route({
      method: "POST",
      path: "/alerts",
      summary: "Text every family (or only the sender, for a test) and post an urgent announcement",
    })
    .errors({ FORBIDDEN: {} })
    .input(
      type({
        template: AlertTemplate,
        message: type("string.trim").to("1 <= string <= 1000"),
        test: "boolean",
      }),
    )
    .output(Alert),
  latest: api
    .route({
      method: "GET",
      path: "/alerts/latest",
      summary: "The most recent real alert, so the principal is reminded to send All clear",
    })
    .errors({ FORBIDDEN: {} })
    .output(Alert.or("null")),
};
