import "../arktype.config.ts";
import { type } from "arktype";
import { apiErrors } from "../errors.ts";
import { api, postRead } from "../procedure.ts";
import { PersonId, SectionId } from "../schemas.ts";

const Name = {
  id: PersonId,
  givenName: "string",
  familyName: "string",
  "arabicName?": "string | undefined",
  "arabicGivenName?": "string | undefined",
} as const;

/** A student as the office's list and a student's page name them (issue 946). */
const StudentSummary = type({
  ...Name,
  "gradeLevel?": "number.integer | undefined",
  /** No longer at the school. */
  "left?": "true | undefined",
  /** The last day at school, past or coming; absent with no date set. */
  "lastDay?": "string.date.iso.date | undefined",
});

/** Why a student is leaving; only people who manage people see it (docs/privacy.md). */
export const LEAVING_REASONS = ["graduated", "movedAway", "anotherSchool", "other"] as const;
export const LeavingReason = type.enumerated(...LEAVING_REASONS);
export type LeavingReason = typeof LeavingReason.infer;

/** The last day at school: any day a school could mean. */
export const LastDay = type("string.date.iso.date").narrow(
  (d, ctx) => (d >= "2000-01-01" && d <= "2100-12-31") || ctx.reject({ message: "Invalid input" }),
);

/** A conference or lunch that a change to a student's last day cancels or puts back. */
export const LeavingBooking = type.or(
  { kind: "'conference'", startsAt: "string", teacher: Name },
  { kind: "'lunch'", date: "string.date.iso.date", meal: "string" },
);
export type LeavingBooking = typeof LeavingBooking.infer;

const Changes = {
  cancelled: LeavingBooking.array(),
  restored: LeavingBooking.array(),
  /** Cancelled earlier and not put back: the time was taken or removed since. */
  lost: LeavingBooking.array(),
};

/** What saving this last day would do, for this student today. */
export const LeavingPreview = type({
  /** Parents who get no school news or alerts from then. */
  stops: type(Name).array(),
  /** Parents who still get them, for these other children. */
  stays: type({ parents: type(Name).array(), children: type(Name).array() }).array(),
  /** A parent hears of the conferences cancelled or booked again. */
  familyTold: "boolean",
  ...Changes,
});
export type LeavingPreview = typeof LeavingPreview.infer;

export const LeavingResult = type({
  /** Give it to `undoLeaving`; absent after an undo. */
  "saveId?": "string | undefined",
  ...Changes,
});
export type LeavingResult = typeof LeavingResult.infer;

export const StudentRow = StudentSummary.merge({ parents: type(Name).array() });
export type StudentRow = typeof StudentRow.infer;

export const StudentDetail = StudentSummary.merge({
  /** One list per household: parents who live apart are never in the same one. */
  households: type({
    ...Name,
    /** Only for those who may see it today (docs/privacy.md). */
    "phone?": "string | undefined",
    "email?": "string | undefined",
    /** "No school contact" about this student; null when off, absent for those who may not set it. */
    "noContact?": type({ reason: "string" }).or("null").or("undefined"),
  })
    .array()
    .array(),
  /** Brothers and sisters still at the school. */
  siblings: StudentSummary.array(),
  /** Today's classes, or those of the last day for a student who left. */
  classes: type({
    id: SectionId,
    courseName: "string",
    teachers: type(Name).array(),
  }).array(),
  /** The last day set on this student, whether or not their account is locked, with the reason. */
  "leaving?": type({
    lastDay: "string.date.iso.date",
    "reason?": LeavingReason.or("undefined"),
  }).or("undefined"),
  /** The account is locked out, which only the host undoes. */
  "locked?": "true | undefined",
  /** A class through which the viewer may write to this family; absent when they may not. */
  "messageSectionId?": SectionId.or("undefined"),
});
export type StudentDetail = typeof StudentDetail.infer;

export const studentsProcedures = {
  list: postRead
    .route({
      method: "POST",
      path: "/students/search",
      summary:
        "Every student, or those whose own or a parent's name matches, with parents' names. Needs managePeople",
    })
    .errors(apiErrors)
    .input(type({ "query?": "string <= 200 | undefined" }))
    .output(StudentRow.array()),
  get: postRead
    .route({
      method: "POST",
      path: "/students/{studentId}",
      summary: "One student with parents, brothers and sisters, and classes. Needs managePeople",
    })
    .errors(apiErrors)
    .input(type({ studentId: PersonId }))
    .output(StudentDetail),
  leavingPreview: postRead
    .route({
      method: "POST",
      path: "/students/{studentId}/leaving-preview",
      summary: "What saving this last day would do; changes nothing. Needs managePeople",
    })
    .errors(apiErrors)
    .input(type({ studentId: PersonId, lastDay: LastDay }))
    .output(LeavingPreview),
  setLeaving: api
    .route({
      method: "PUT",
      path: "/students/{studentId}/leaving",
      summary: "Set, move or clear a student's last day. Needs managePeople",
    })
    .errors(apiErrors)
    .input(
      type({
        studentId: PersonId,
        /** Null: not leaving, or came back to school. */
        lastDay: LastDay.or("null"),
        "reason?": LeavingReason.or("null").or("undefined"),
        /** What the screen showed: CONFLICT, changing nothing, when it has changed since. */
        "seen?": type({
          lastDay: "string.date.iso.date | null",
          reason: LeavingReason.or("null"),
        }).or("undefined"),
      }),
    )
    .output(LeavingResult),
  setNoContact: api
    .route({
      method: "PUT",
      path: "/students/{studentId}/guardians/{guardianId}/no-contact",
      summary:
        "Close or open again conversations about this student to this guardian. Needs setNoContact, and never for one's own child",
    })
    .errors(apiErrors)
    .input(
      type({
        studentId: PersonId,
        guardianId: PersonId,
        on: "boolean",
        /** For the audit log, and the page while it is on. */
        reason: type("string.trim").to("3 <= string <= 500"),
        /** `noContact.reason` as the page showed it, null for none. Changed since: CONFLICT. */
        was: "string | null",
      }),
    )
    .output(type({ ok: "true" })),
  undoLeaving: api
    .route({
      method: "POST",
      path: "/students/{studentId}/leaving/undo",
      summary: "Undo the last change to a student's last day. Needs managePeople",
    })
    .errors(apiErrors)
    .input(type({ studentId: PersonId, saveId: "string" }))
    .output(LeavingResult),
};
