import "../arktype.config.ts";
import { type } from "arktype";
import { api, postRead } from "../procedure.ts";
import { IsoDateTime, SchoolScoped } from "../record.ts";
import { Language, PersonId } from "../schemas.ts";
import { ErrorRef } from "./incidents.ts";

/** What a note is about, picked with one tap. Notes from before the choice existed are "idea". */
export const FEEDBACK_CATEGORIES = ["broken", "confusing", "expected_other", "idea"] as const;
export const FeedbackCategory = type.enumerated(...FEEDBACK_CATEGORIES);
export type FeedbackCategory = typeof FeedbackCategory.infer;
export const FEEDBACK_STATUSES = ["open", "resolved"] as const;
export const FeedbackStatus = type.enumerated(...FEEDBACK_STATUSES);
export type FeedbackStatus = typeof FeedbackStatus.infer;

const AppVersion = type("string <= 100");
const Viewport = type("'phone' | 'tablet' | 'desktop'");

/** A note from the feedback button on every screen until beta ends (issue 132): who sent it and from which page. */
export const Feedback = SchoolScoped.merge({
  at: IsoDateTime,
  personId: PersonId,
  personName: "string",
  page: "string <= 500",
  /** Blank when the category and page say enough. */
  note: "string <= 5000",
  category: FeedbackCategory,
  status: FeedbackStatus,
  /** The code of the error the person was shown, as in the incident list. */
  errorRef: ErrorRef.or("null"),
  appVersion: AppVersion.or("null"),
  language: Language.or("null"),
  viewport: Viewport.or("null"),
});
export type Feedback = typeof Feedback.infer;

export const feedbackProcedures = {
  send: api
    .route({
      method: "POST",
      path: "/feedback",
      summary: "Save a note from the feedback button with the page it came from. Anyone signed in",
    })
    .input(
      Feedback.pick("page", "note")
        .merge({
          category: FeedbackCategory.default("idea"),
          "errorRef?": ErrorRef.or("undefined"),
          "appVersion?": AppVersion.or("undefined"),
          "language?": Language.or("undefined"),
          "viewport?": Viewport.or("undefined"),
        })
        // A page that broke or confused someone is worth knowing about without a word; an idea isn't.
        .narrow(
          (f, ctx) =>
            f.category !== "idea" ||
            f.note.trim() !== "" ||
            ctx.reject({ message: "Invalid input", relativePath: ["note"] }),
        ),
    )
    .output(type({ id: "string" })),
  list: postRead
    .route({
      method: "POST",
      path: "/feedback/list",
      summary: "Every feedback note, newest first. Principal only, for triage",
    })
    .errors({ FORBIDDEN: {} })
    .output(Feedback.array()),
  setStatus: api
    .route({
      method: "POST",
      path: "/feedback/status",
      summary: "Mark a feedback note resolved, or open again. Principal only",
    })
    .errors({ FORBIDDEN: {}, NOT_FOUND: {} })
    .input(Feedback.pick("id", "status"))
    .output(Feedback.pick("id", "status")),
};
